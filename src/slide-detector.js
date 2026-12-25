'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { requireFfmpeg, runFfmpeg, probeVideo, formatTimestamp } = require('./ffmpeg');

const SAMPLE_W = 160;
const SAMPLE_H = 90;
const FRAME_BYTES = SAMPLE_W * SAMPLE_H;

/**
 * Normalize grayscale frame to zero-mean / unit-variance-ish scale so classroom
 * lighting flickers or exposure shifts don't trigger false slide changes.
 */
function normalizeBrightness(frame) {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i];
  const mean = sum / frame.length;
  const out = new Float32Array(frame.length);
  let sq = 0;
  for (let i = 0; i < frame.length; i++) {
    const v = frame[i] - mean;
    out[i] = v;
    sq += v * v;
  }
  const std = Math.sqrt(sq / frame.length) || 1;
  const inv = 1 / std;
  for (let i = 0; i < frame.length; i++) out[i] *= inv;
  return out;
}

/**
 * Compute structural block-difference score between two frames in [0, 1].
 * Uses 8x6 spatial blocks so a tiny moving cursor or small webcam corner does
 * not cause false triggers, while genuine slide content changes register cleanly.
 */
function frameDiffScore(a, b, classroomMode) {
  if (classroomMode) {
    // Brightness-invariant normalized correlation distance across 8x6 blocks
    const na = normalizeBrightness(a);
    const nb = normalizeBrightness(b);
    let diffBlocks = 0;
    const cols = 8;
    const rows = 6;
    const bw = Math.floor(SAMPLE_W / cols);
    const bh = Math.floor(SAMPLE_H / rows);
    let totalDiff = 0;

    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        let blockSad = 0;
        for (let y = by * bh; y < (by + 1) * bh; y++) {
          const row = y * SAMPLE_W;
          for (let x = bx * bw; x < (bx + 1) * bw; x++) {
            blockSad += Math.abs(na[row + x] - nb[row + x]);
          }
        }
        const avg = blockSad / (bw * bh);
        totalDiff += avg;
        if (avg > 0.35) diffBlocks++;
      }
    }
    const meanScore = (totalDiff / (cols * rows)) * 0.55;
    const blockRatio = diffBlocks / (cols * rows);
    return Math.min(1, meanScore * 0.6 + blockRatio * 0.4);
  }

  // Online course / screen-recording mode: pixel-accurate changed-pixel ratio
  let changed = 0;
  let sad = 0;
  for (let i = 0; i < FRAME_BYTES; i++) {
    const d = Math.abs(a[i] - b[i]);
    sad += d;
    if (d > 16) changed++;
  }
  const changedRatio = changed / FRAME_BYTES;
  const meanAbs = sad / (FRAME_BYTES * 255);
  return Math.min(1, changedRatio * 0.75 + meanAbs * 1.5);
}

/**
 * Measure whether `curr` is an incremental PPT animation build on top of `prev`:
 * - Background/existing layout remains mostly unchanged (high block overlap)
 * - New visual edges/content appear in previously uniform regions while existing
 *   content regions stay intact.
 */
function isIncrementalBuild(prev, curr) {
  const cols = 10;
  const rows = 6;
  const bw = Math.floor(SAMPLE_W / cols);
  const bh = Math.floor(SAMPLE_H / rows);

  let unchangedBlocks = 0;
  let addedBlocks = 0;
  let replacedBlocks = 0;

  for (let by = 0; by < rows; by++) {
    for (let bx = 0; bx < cols; bx++) {
      let sad = 0;
      let prevVar = 0;
      let currVar = 0;
      let pSum = 0;
      let cSum = 0;
      const count = bw * bh;

      for (let y = by * bh; y < (by + 1) * bh; y++) {
        const row = y * SAMPLE_W;
        for (let x = bx * bw; x < (bx + 1) * bw; x++) {
          const pv = prev[row + x];
          const cv = curr[row + x];
          sad += Math.abs(pv - cv);
          pSum += pv;
          cSum += cv;
        }
      }

      const avgDiff = sad / count;
      if (avgDiff < 4.5) {
        unchangedBlocks++;
        continue;
      }

      const pMean = pSum / count;
      const cMean = cSum / count;
      for (let y = by * bh; y < (by + 1) * bh; y++) {
        const row = y * SAMPLE_W;
        for (let x = bx * bw; x < (bx + 1) * bw; x++) {
          const dp = prev[row + x] - pMean;
          const dc = curr[row + x] - cMean;
          prevVar += dp * dp;
          currVar += dc * dc;
        }
      }
      prevVar /= count;
      currVar /= count;

      // Block was nearly blank/flat before and now has text/graphics -> animation bullet appeared!
      if (prevVar < 35 && currVar > prevVar * 2.2 + 25) {
        addedBlocks++;
      } else {
        replacedBlocks++;
      }
    }
  }

  const total = cols * rows;
  const unchangedRatio = unchangedBlocks / total;
  return unchangedRatio >= 0.52 && addedBlocks >= 1 && replacedBlocks <= Math.max(3, addedBlocks);
}

/**
 * Build FFmpeg crop filter string from normalized ROI { x, y, w, h } in [0, 1].
 */
function buildRoiFilter(roi, videoW, videoH) {
  if (!roi || !videoW || !videoH) return null;
  const x = Math.max(0, Math.min(0.95, Number(roi.x) || 0));
  const y = Math.max(0, Math.min(0.95, Number(roi.y) || 0));
  const w = Math.max(0.05, Math.min(1 - x, Number(roi.w) || 1));
  const h = Math.max(0.05, Math.min(1 - y, Number(roi.h) || 1));
  if (x <= 0.005 && y <= 0.005 && w >= 0.99 && h >= 0.99) return null;

  const px = Math.round(x * videoW);
  const py = Math.round(y * videoH);
  const pw = Math.max(32, Math.round(w * videoW) & ~1);
  const ph = Math.max(32, Math.round(h * videoH) & ~1);
  return `crop=${pw}:${ph}:${px}:${py}`;
}

/**
 * Extract low-res grayscale samples across the whole video in a single FFmpeg pass.
 */
function sampleGrayscaleFrames(videoPath, sampleFps, cropFilter, onProgress, durationSec) {
  const bin = requireFfmpeg();
  const vfParts = [`fps=${sampleFps}`];
  if (cropFilter) vfParts.push(cropFilter);
  vfParts.push(`scale=${SAMPLE_W}:${SAMPLE_H}:flags=fast_bilinear`);

  return new Promise((resolve, reject) => {
    const child = spawn(
      bin,
      [
        '-v', 'error',
        '-i', videoPath,
        '-vf', vfParts.join(','),
        '-f', 'rawvideo',
        '-pix_fmt', 'gray',
        'pipe:1',
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    const frames = [];
    let pending = Buffer.alloc(0);
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      pending = pending.length ? Buffer.concat([pending, chunk]) : chunk;
      while (pending.length >= FRAME_BYTES) {
        const frame = Buffer.from(pending.subarray(0, FRAME_BYTES));
        pending = pending.subarray(FRAME_BYTES);
        frames.push(frame);
        if (onProgress && durationSec > 0 && frames.length % 10 === 0) {
          const pct = Math.min(100, Math.round((frames.length / (durationSec * sampleFps)) * 100));
          onProgress(pct);
        }
      }
    });

    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(frames);
      else reject(new Error(`Frame sampling failed (exit ${code}): ${stderr.trim()}`));
    });
  });
}

/**
 * Main slide detection + high-res PNG extraction pipeline.
 *
 * @param {object} opts
 * @param {string} opts.videoPath
 * @param {string} opts.outputDir
 * @param {'online'|'classroom'} [opts.mode='online']
 * @param {{x:number,y:number,w:number,h:number}|null} [opts.roi]
 * @param {number} [opts.sampleFps]       Sampling rate in Hz (default: 1.0 for online, 0.8 for classroom)
 * @param {number} [opts.threshold]       Change sensitivity [0.02..0.40]
 * @param {number} [opts.minStableSec]    Minimum stable duration before capturing (skips transitions/occlusions)
 * @param {boolean} [opts.mergeAnimations=true] Merge incremental bullet-point builds into final complete slide
 * @param {number} [opts.maxSlides=200]
 * @param {(stage:string, pct:number, msg:string)=>void} [opts.onProgress]
 */
async function extractSlides(opts) {
  const videoPath = opts.videoPath;
  const outputDir = opts.outputDir;
  const classroomMode = opts.mode === 'classroom';
  const info = probeVideo(videoPath);
  if (info.duration <= 0) {
    throw new Error('Unable to read video duration. Ensure the file is a valid video.');
  }

  const sampleFps = Number(opts.sampleFps) || (info.duration > 3600 ? 0.5 : classroomMode ? 0.8 : 1.0);
  const threshold = Number(opts.threshold) || (classroomMode ? 0.14 : 0.045);
  const stableMotionLimit = classroomMode ? 0.045 : 0.015;
  const minStableSec = typeof opts.minStableSec === 'number' ? opts.minStableSec : (classroomMode ? 1.5 : 0.8);
  const minStableSamples = Math.max(1, Math.round(minStableSec * sampleFps));
  const mergeAnimations = opts.mergeAnimations !== false;
  const maxSlides = Number(opts.maxSlides) || 200;
  const report = opts.onProgress || (() => {});

  const cropFilter = buildRoiFilter(opts.roi, info.width, info.height);
  const slidesDir = path.join(outputDir, 'slides');
  fs.mkdirSync(slidesDir, { recursive: true });

  report('sampling', 5, `正在扫描视频帧（时长 ${formatTimestamp(info.duration)}，模式：${classroomMode ? '教室录播' : '网课录屏'}）...`);
  const frames = await sampleGrayscaleFrames(
    videoPath,
    sampleFps,
    cropFilter,
    (p) => report('sampling', 5 + Math.round(p * 0.45), `正在分析画面变化 (${p}%)...`),
    info.duration
  );

  if (frames.length === 0) {
    throw new Error('No video frames could be decoded.');
  }

  report('detecting', 52, `已扫描 ${frames.length} 帧，正在识别稳定换页与去重...`);

  // Step 1: Identify stable plateaus (filters out transitions & teacher walking across screen)
  const plateaus = [];
  let runStart = 0;
  for (let i = 1; i <= frames.length; i++) {
    const isEnd = i === frames.length;
    const motion = isEnd ? 1 : frameDiffScore(frames[i - 1], frames[i], classroomMode);
    if (motion > stableMotionLimit) {
      const runLen = i - runStart;
      if (runLen >= minStableSamples) {
        // Pick the clean frame near the end of the plateau (avoids early fade-in)
        const repIdx = Math.min(i - 1, runStart + Math.floor(runLen * 0.6));
        plateaus.push({
          startIdx: runStart,
          endIdx: i - 1,
          repIdx,
          startSec: runStart / sampleFps,
          endSec: i / sampleFps,
          captureSec: repIdx / sampleFps,
        });
      }
      runStart = i;
    }
  }

  // Fallback if video is very short or continuously moving
  if (plateaus.length === 0) {
    plateaus.push({
      startIdx: 0,
      endIdx: frames.length - 1,
      repIdx: Math.floor(frames.length / 2),
      startSec: 0,
      endSec: info.duration,
      captureSec: info.duration / 2,
    });
  }

  // Step 2: Deduplicate & optionally merge incremental PPT animations
  const selected = [];
  for (const p of plateaus) {
    const currFrame = frames[p.repIdx];
    if (selected.length === 0) {
      selected.push({ ...p, frame: currFrame, mergedCount: 1 });
      continue;
    }

    const last = selected[selected.length - 1];
    const diff = frameDiffScore(last.frame, currFrame, classroomMode);

    if (diff < threshold) {
      // Same slide (e.g. teacher paused, moved mouse, or briefly walked past) -> extend end time
      last.endSec = p.endSec;
      continue;
    }

    // Check if it's an incremental bullet build on the exact same slide
    if (mergeAnimations && !classroomMode && isIncrementalBuild(last.frame, currFrame)) {
      last.frame = currFrame;
      last.repIdx = p.repIdx;
      last.captureSec = p.captureSec;
      last.endSec = p.endSec;
      last.mergedCount++;
      continue;
    }

    // Check against recent 3 slides (handles teacher jumping back & forth briefly — optional dedupe for immediate repeat)
    if (selected.length >= 2) {
      const prev2 = selected[selected.length - 2];
      if (frameDiffScore(prev2.frame, currFrame, classroomMode) < threshold * 0.7 && (p.endSec - p.startSec) < 2.5) {
        // Brief accidental flicker back to previous slide
        continue;
      }
    }

    if (selected.length < maxSlides) {
      selected.push({ ...p, frame: currFrame, mergedCount: 1 });
    }
  }

  // Extend last slide's endSec to full video duration & close gaps cleanly for transcript alignment
  for (let i = 0; i < selected.length; i++) {
    if (i === 0) selected[i].startSec = 0;
    selected[i].endSec = i + 1 < selected.length ? selected[i + 1].startSec : info.duration;
  }

  report('extracting', 60, `检测到 ${selected.length} 页不重复 PPT，正在截取高清画面...`);

  // Step 3: Extract crisp full-res PNGs at each selected timestamp
  const slides = [];
  const vfExtract = [];
  if (cropFilter) vfExtract.push(cropFilter);
  if (classroomMode) {
    // Gentle contrast & unsharp mask for projector/classroom clarity
    vfExtract.push('unsharp=5:5:0.7:5:5:0.0');
  }
  // Cap width at 1920 for huge 4K videos while keeping 1080p/720p native
  vfExtract.push("scale='min(1920,iw)':-2:flags=lanczos");
  const vfStr = vfExtract.join(',');

  for (let i = 0; i < selected.length; i++) {
    const s = selected[i];
    const index = i + 1;
    const tsLabel = formatTimestamp(s.captureSec).replace(/:/g, '-');
    const fileName = `slide_${String(index).padStart(3, '0')}_${tsLabel}.png`;
    const filePath = path.join(slidesDir, fileName);

    await runFfmpeg([
      '-y',
      '-v', 'error',
      '-ss', s.captureSec.toFixed(2),
      '-i', videoPath,
      '-frames:v', '1',
      '-vf', vfStr,
      filePath,
    ]);

    const imgInfo = probeImageSize(filePath);
    slides.push({
      id: index,
      fileName,
      filePath,
      width: imgInfo.width || info.width,
      height: imgInfo.height || info.height,
      startSec: Math.round(s.startSec * 100) / 100,
      endSec: Math.round(s.endSec * 100) / 100,
      captureSec: Math.round(s.captureSec * 100) / 100,
      timestamp: formatTimestamp(s.captureSec),
      timeRange: `${formatTimestamp(s.startSec)} - ${formatTimestamp(s.endSec)}`,
      mergedAnimations: s.mergedCount,
      ocrText: '',
      transcript: '',
      aiTitle: '',
      aiSummary: '',
      selected: true,
    });

    const pct = 60 + Math.round(((i + 1) / selected.length) * 35);
    report('extracting', pct, `已截取第 ${index}/${selected.length} 页高清 PPT...`);
  }

  return {
    videoInfo: info,
    mode: classroomMode ? 'classroom' : 'online',
    roi: opts.roi || null,
    slides,
  };
}

/**
 * Read PNG width & height directly from the 24-byte PNG IHDR header (zero deps).
 */
function probeImageSize(pngPath) {
  try {
    const fd = fs.openSync(pngPath, 'r');
    const buf = Buffer.alloc(24);
    fs.readSync(fd, buf, 0, 24, 0);
    fs.closeSync(fd);
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
      return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
      };
    }
  } catch {}
  return { width: 1280, height: 720 };
}

async function extractPreviewFrame(videoPath, outJpgPath, atSec) {
  const info = probeVideo(videoPath);
  const seek = typeof atSec === 'number' && atSec >= 0
    ? Math.min(atSec, Math.max(0, info.duration - 0.1))
    : Math.min(info.duration * 0.2, Math.max(0, info.duration - 0.1));

  await runFfmpeg([
    '-y',
    '-v', 'error',
    '-ss', seek.toFixed(2),
    '-i', videoPath,
    '-frames:v', '1',
    '-q:v', '3',
    outJpgPath,
  ]);
  return info;
}

module.exports = {
  extractSlides,
  extractPreviewFrame,
  probeImageSize,
  frameDiffScore,
  isIncrementalBuild,
};
