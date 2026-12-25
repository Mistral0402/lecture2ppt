#!/usr/bin/env node
'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const { FFMPEG_BIN, TESSERACT_BIN, WHISPER_BIN, SYSTEM_PROXY, probeVideo } = require('../src/ffmpeg');
const { extractSlides, extractPreviewFrame } = require('../src/slide-detector');
const { parseSubtitles, alignTranscriptToSlides } = require('../src/subtitle-parser');
const { transcribeLectureAudio, enrichSlidesWithAi } = require('../src/ai-service');
const { buildPptxBuffer } = require('../src/pptx-builder');
const { buildPdfBuffer } = require('../src/pdf-builder');
const { buildMarkdownHandout, buildHtmlHandout } = require('../src/handout-builder');
const { createZipBuffer } = require('../src/zip-writer');

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || '127.0.0.1';
const PUBLIC_DIR = path.join(__dirname, 'public');
const WORK_ROOT = path.join(os.tmpdir(), 'lecture2ppt-work');
fs.mkdirSync(WORK_ROOT, { recursive: true });

const jobs = new Map();
const uploads = new Map();

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 10 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (c) => {
      total += c.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function resolveVideoPath(body) {
  if (body.uploadId && uploads.has(body.uploadId)) {
    return uploads.get(body.uploadId).filePath;
  }
  if (body.videoPath) {
    const clean = String(body.videoPath).trim().replace(/^["']|["']$/g, '');
    if (fs.existsSync(clean) && fs.statSync(clean).isFile()) {
      return clean;
    }
    throw new Error(`找不到本地视频文件：${clean}`);
  }
  throw new Error('请先上传视频文件，或输入有效的本机视频路径。');
}

function sanitizeFileBase(name) {
  return String(name || 'lecture')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_')
    .slice(0, 64) || 'lecture';
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.json': 'application/json; charset=utf-8',
};

const server = http.createServer(async (req, res) => {
  try {
    const reqUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    const pathname = reqUrl.pathname;

    // 1. Health & capabilities
    if (pathname === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, {
        ok: true,
        version: '1.0.0',
        ffmpegAvailable: Boolean(FFMPEG_BIN),
        tesseractAvailable: Boolean(TESSERACT_BIN),
        whisperAvailable: Boolean(WHISPER_BIN),
        proxyDetected: SYSTEM_PROXY ? `http://${SYSTEM_PROXY.host}:${SYSTEM_PROXY.port}` : null,
      });
    }

    // 2. Streaming raw video upload (handles 2GB+ videos cleanly without buffering in RAM)
    if (pathname === '/api/upload' && req.method === 'POST') {
      const origName = decodeURIComponent(req.headers['x-file-name'] || 'lecture.mp4');
      const ext = path.extname(origName).toLowerCase() || '.mp4';
      const uploadId = crypto.randomBytes(8).toString('hex');
      const destPath = path.join(WORK_ROOT, `upload_${uploadId}${ext}`);

      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(destPath);
        req.pipe(ws);
        ws.on('finish', resolve);
        ws.on('error', reject);
        req.on('error', reject);
      });

      const info = probeVideo(destPath);
      uploads.set(uploadId, { filePath: destPath, origName, info });
      return sendJson(res, 200, { uploadId, origName, info });
    }

    // 3. Probe video + return preview frame for ROI cropper
    if (pathname === '/api/probe' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const videoPath = resolveVideoPath(body);
      const previewId = crypto.randomBytes(6).toString('hex');
      const previewPath = path.join(WORK_ROOT, `preview_${previewId}.jpg`);
      const info = await extractPreviewFrame(videoPath, previewPath, typeof body.atSec === 'number' ? body.atSec : undefined);
      const previewBase64 = fs.readFileSync(previewPath).toString('base64');
      fs.rmSync(previewPath, { force: true });

      return sendJson(res, 200, {
        info,
        title: path.basename(videoPath, path.extname(videoPath)),
        previewDataUrl: `data:image/jpeg;base64,${previewBase64}`,
      });
    }

    // 4. Start extraction job
    if (pathname === '/api/jobs' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const videoPath = resolveVideoPath(body);
      const jobId = crypto.randomBytes(8).toString('hex');
      const jobDir = path.join(WORK_ROOT, `job_${jobId}`);
      fs.mkdirSync(jobDir, { recursive: true });

      const baseTitle = body.title
        || (body.uploadId && uploads.get(body.uploadId) ? path.basename(uploads.get(body.uploadId).origName, path.extname(uploads.get(body.uploadId).origName)) : path.basename(videoPath, path.extname(videoPath)));

      const job = {
        id: jobId,
        status: 'running',
        stage: 'init',
        progress: 2,
        message: '任务已创建，正在准备分析视频...',
        title: baseTitle,
        mode: body.mode === 'classroom' ? 'classroom' : 'online',
        jobDir,
        videoInfo: null,
        slides: [],
        overallSummary: '',
        error: null,
        warnings: [],
      };
      jobs.set(jobId, job);

      // Run async extraction pipeline
      (async () => {
        try {
          const result = await extractSlides({
            videoPath,
            outputDir: jobDir,
            mode: job.mode,
            roi: body.roi || null,
            threshold: body.threshold ? Number(body.threshold) : undefined,
            minStableSec: body.minStableSec ? Number(body.minStableSec) : undefined,
            mergeAnimations: body.mergeAnimations !== false,
            onProgress: (stage, pct, msg) => {
              job.stage = stage;
              job.progress = Math.min(78, Math.round(pct * 0.78));
              job.message = msg;
            },
          });

          job.videoInfo = result.videoInfo;
          job.slides = result.slides;

          // Subtitle alignment OR Speech-to-Text
          const aiConfig = body.aiConfig || {};
          if (body.subtitleText && String(body.subtitleText).trim()) {
            job.stage = 'subtitles';
            job.progress = 82;
            job.message = '正在将字幕按时间轴对齐到每一页 PPT...';
            const segments = parseSubtitles(body.subtitleText);
            alignTranscriptToSlides(job.slides, segments);
          } else if (aiConfig.enableStt && job.videoInfo.hasAudio) {
            job.stage = 'stt';
            job.progress = 82;
            try {
              const segments = await transcribeLectureAudio(videoPath, jobDir, aiConfig, (_s, msg) => {
                job.message = msg;
              });
              alignTranscriptToSlides(job.slides, segments);
            } catch (err) {
              job.warnings.push(`语音转写跳过：${err.message}`);
            }
          }

          // Optional OCR & LLM Handout synthesis
          if (aiConfig.enableVisionOcr || aiConfig.enableLocalOcr || (aiConfig.llmBaseUrl && aiConfig.llmModel)) {
            job.stage = 'ai';
            job.progress = 90;
            try {
              const enriched = await enrichSlidesWithAi(job.slides, aiConfig, (_s, msg) => {
                job.message = msg;
              });
              job.overallSummary = enriched.overallSummary || '';
            } catch (err) {
              job.warnings.push(`AI 讲义整理部分失败：${err.message}`);
            }
          }

          job.status = 'completed';
          job.stage = 'done';
          job.progress = 100;
          job.message = `提取完成！共获得 ${job.slides.length} 页精选 PPT`;
        } catch (err) {
          job.status = 'failed';
          job.error = err && err.message ? err.message : String(err);
          job.message = `处理失败：${job.error}`;
        }
      })();

      return sendJson(res, 200, { jobId });
    }

    // 5. Poll job status & slides
    const jobMatch = pathname.match(/^\/api\/jobs\/([a-f0-9]+)$/);
    if (jobMatch && req.method === 'GET') {
      const job = jobs.get(jobMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'Job not found' });
      return sendJson(res, 200, {
        id: job.id,
        status: job.status,
        stage: job.stage,
        progress: job.progress,
        message: job.message,
        title: job.title,
        mode: job.mode,
        videoInfo: job.videoInfo,
        overallSummary: job.overallSummary,
        warnings: job.warnings,
        error: job.error,
        slides: job.slides.map((s) => ({
          ...s,
          imageUrl: `/api/jobs/${job.id}/slides/${encodeURIComponent(s.fileName)}`,
        })),
      });
    }

    // 6. Serve slide PNG image
    const slideMatch = pathname.match(/^\/api\/jobs\/([a-f0-9]+)\/slides\/([^/]+)$/);
    if (slideMatch && req.method === 'GET') {
      const job = jobs.get(slideMatch[1]);
      if (!job) return sendJson(res, 404, { error: 'Job not found' });
      const fileName = path.basename(decodeURIComponent(slideMatch[2]));
      const imgPath = path.join(job.jobDir, 'slides', fileName);
      if (!fs.existsSync(imgPath)) return sendJson(res, 404, { error: 'Slide not found' });
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' });
      fs.createReadStream(imgPath).pipe(res);
      return;
    }

    // 7. Export PPTX / PDF / Markdown / HTML / ZIP bundle (respects user edits & selection!)
    const exportMatch = pathname.match(/^\/api\/jobs\/([a-f0-9]+)\/export$/);
    if (exportMatch && req.method === 'POST') {
      const job = jobs.get(exportMatch[1]);
      if (!job || job.status !== 'completed') {
        return sendJson(res, 400, { error: 'Job is not ready for export' });
      }
      const body = await readJsonBody(req);
      const format = String(body.format || 'pptx').toLowerCase();

      // Apply any user edits (selected toggle, aiTitle, aiSummary, transcript, ocrText)
      if (Array.isArray(body.slides)) {
        for (const edit of body.slides) {
          const target = job.slides.find((s) => s.id === Number(edit.id));
          if (target) {
            if (typeof edit.selected === 'boolean') target.selected = edit.selected;
            if (typeof edit.aiTitle === 'string') target.aiTitle = edit.aiTitle;
            if (typeof edit.aiSummary === 'string') target.aiSummary = edit.aiSummary;
            if (typeof edit.transcript === 'string') target.transcript = edit.transcript;
            if (typeof edit.ocrText === 'string') target.ocrText = edit.ocrText;
          }
        }
      }
      if (typeof body.title === 'string' && body.title.trim()) job.title = body.title.trim();
      if (typeof body.overallSummary === 'string') job.overallSummary = body.overallSummary;

      const base = sanitizeFileBase(job.title);
      const encodedBase = encodeURIComponent(base);

      if (format === 'pptx') {
        const buf = buildPptxBuffer(job.slides, { title: job.title });
        res.writeHead(200, {
          'Content-Type': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
          'Content-Length': buf.length,
          'Content-Disposition': `attachment; filename="${encodedBase}.pptx"; filename*=UTF-8''${encodedBase}.pptx`,
        });
        return res.end(buf);
      }

      if (format === 'pdf') {
        const buf = await buildPdfBuffer(job.slides);
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Length': buf.length,
          'Content-Disposition': `attachment; filename="${encodedBase}.pdf"; filename*=UTF-8''${encodedBase}.pdf`,
        });
        return res.end(buf);
      }

      if (format === 'md' || format === 'markdown') {
        const md = buildMarkdownHandout(job);
        const buf = Buffer.from(md, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Length': buf.length,
          'Content-Disposition': `attachment; filename="${encodedBase}_handout.md"; filename*=UTF-8''${encodedBase}_handout.md`,
        });
        return res.end(buf);
      }

      if (format === 'html') {
        const html = buildHtmlHandout(job);
        const buf = Buffer.from(html, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': buf.length,
          'Content-Disposition': `attachment; filename="${encodedBase}_handout.html"; filename*=UTF-8''${encodedBase}_handout.html`,
        });
        return res.end(buf);
      }

      if (format === 'zip') {
        const active = job.slides.filter((s) => s.selected !== false);
        const pptxBuf = buildPptxBuffer(active, { title: job.title });
        const pdfBuf = await buildPdfBuffer(active);
        const mdText = buildMarkdownHandout(job);
        const htmlText = buildHtmlHandout(job);

        const zipEntries = [
          { name: `${base}.pptx`, data: pptxBuf, compress: false },
          { name: `${base}.pdf`, data: pdfBuf, compress: false },
          { name: 'handout.md', data: mdText },
          { name: 'handout.html', data: htmlText },
          ...active.map((s) => ({
            name: `slides/${s.fileName}`,
            data: fs.readFileSync(s.filePath),
            compress: false,
          })),
        ];
        const zipBuf = createZipBuffer(zipEntries);
        res.writeHead(200, {
          'Content-Type': 'application/zip',
          'Content-Length': zipBuf.length,
          'Content-Disposition': `attachment; filename="${encodedBase}_study_pack.zip"; filename*=UTF-8''${encodedBase}_study_pack.zip`,
        });
        return res.end(zipBuf);
      }

      return sendJson(res, 400, { error: `Unsupported export format: ${format}` });
    }

    // Serve static files from web/public
    const relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    const safePath = path.normalize(path.join(PUBLIC_DIR, relPath));
    if (!safePath.startsWith(PUBLIC_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not Found');
    }
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    fs.createReadStream(safePath).pipe(res);
  } catch (err) {
    if (!res.headersSent) {
      sendJson(res, 500, { error: err && err.message ? err.message : 'Internal server error' });
    } else {
      res.end();
    }
  }
});

const SHOULD_OPEN = process.argv.includes('--open');

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`Lecture2PPT Web Studio running at ${url}`);
  console.log(`FFmpeg:    ${FFMPEG_BIN || 'NOT FOUND'}`);
  console.log(`Tesseract: ${TESSERACT_BIN || 'not installed (optional)'}`);
  console.log(`Whisper:   ${WHISPER_BIN || 'not installed (optional)'}`);
  if (SYSTEM_PROXY) console.log(`Proxy:     http://${SYSTEM_PROXY.host}:${SYSTEM_PROXY.port} (auto-detected)`);
  if (SHOULD_OPEN) {
    try {
      if (process.platform === 'win32') {
        spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
      } else if (process.platform === 'darwin') {
        spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
      } else {
        spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
      }
    } catch {}
  }
});
