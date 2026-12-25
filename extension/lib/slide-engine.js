/**
 * Pure-browser dual-mode Slide Detector & OpenAI-compatible AI Handout Engine.
 * Works 100% client-side on GitHub Pages for:
 *   1. Live Tab / Screen Capture (getDisplayMedia) — works on ANY logged-in school portal / MOOC!
 *   2. Direct public video URL (.mp4 / .webm)
 *   3. Local video file drop (zero server upload!)
 */
(function (global) {
  'use strict';

  const SAMPLE_W = 160;
  const SAMPLE_H = 90;
  const FRAME_BYTES = SAMPLE_W * SAMPLE_H;

  function rgbaToGray(rgba) {
    const gray = new Uint8Array(FRAME_BYTES);
    for (let i = 0, p = 0; i < FRAME_BYTES; i++, p += 4) {
      gray[i] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
    return gray;
  }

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
    const inv = 1 / (Math.sqrt(sq / frame.length) || 1);
    for (let i = 0; i < frame.length; i++) out[i] *= inv;
    return out;
  }

  function frameDiffScore(a, b, classroomMode) {
    if (classroomMode) {
      const na = normalizeBrightness(a);
      const nb = normalizeBrightness(b);
      const cols = 8, rows = 6;
      const bw = Math.floor(SAMPLE_W / cols);
      const bh = Math.floor(SAMPLE_H / rows);
      let diffBlocks = 0;
      let totalDiff = 0;
      for (let by = 0; by < rows; by++) {
        for (let bx = 0; bx < cols; bx++) {
          let sad = 0;
          for (let y = by * bh; y < (by + 1) * bh; y++) {
            const row = y * SAMPLE_W;
            for (let x = bx * bw; x < (bx + 1) * bw; x++) {
              sad += Math.abs(na[row + x] - nb[row + x]);
            }
          }
          const avg = sad / (bw * bh);
          totalDiff += avg;
          if (avg > 0.35) diffBlocks++;
        }
      }
      return Math.min(1, (totalDiff / (cols * rows)) * 0.33 + (diffBlocks / (cols * rows)) * 0.4);
    }

    let changed = 0;
    let sad = 0;
    for (let i = 0; i < FRAME_BYTES; i++) {
      const d = Math.abs(a[i] - b[i]);
      sad += d;
      if (d > 16) changed++;
    }
    return Math.min(1, (changed / FRAME_BYTES) * 0.75 + (sad / (FRAME_BYTES * 255)) * 1.5);
  }

  function isIncrementalBuild(prev, curr) {
    const cols = 10, rows = 6;
    const bw = Math.floor(SAMPLE_W / cols);
    const bh = Math.floor(SAMPLE_H / rows);
    let unchanged = 0, added = 0, replaced = 0;

    for (let by = 0; by < rows; by++) {
      for (let bx = 0; bx < cols; bx++) {
        let sad = 0, pSum = 0, cSum = 0;
        const cnt = bw * bh;
        for (let y = by * bh; y < (by + 1) * bh; y++) {
          const row = y * SAMPLE_W;
          for (let x = bx * bw; x < (bx + 1) * bw; x++) {
            const pv = prev[row + x], cv = curr[row + x];
            sad += Math.abs(pv - cv);
            pSum += pv;
            cSum += cv;
          }
        }
        if (sad / cnt < 4.5) { unchanged++; continue; }
        const pMean = pSum / cnt, cMean = cSum / cnt;
        let pVar = 0, cVar = 0;
        for (let y = by * bh; y < (by + 1) * bh; y++) {
          const row = y * SAMPLE_W;
          for (let x = bx * bw; x < (bx + 1) * bw; x++) {
            const dp = prev[row + x] - pMean, dc = curr[row + x] - cMean;
            pVar += dp * dp;
            cVar += dc * dc;
          }
        }
        pVar /= cnt;
        cVar /= cnt;
        if (pVar < 35 && cVar > pVar * 2.2 + 25) added++;
        else replaced++;
      }
    }
    return (unchanged / (cols * rows)) >= 0.52 && added >= 1 && replaced <= Math.max(3, added);
  }

  function captureVideoRegion(video, roi, maxWidth) {
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    const rx = roi ? Math.round(roi.x * vw) : 0;
    const ry = roi ? Math.round(roi.y * vh) : 0;
    const rw = roi ? Math.max(32, Math.round(roi.w * vw)) : vw;
    const rh = roi ? Math.max(32, Math.round(roi.h * vh)) : vh;

    const capW = maxWidth && rw > maxWidth ? maxWidth : rw;
    const capH = Math.max(16, Math.round(rh * (capW / rw)));

    const fullCanvas = document.createElement('canvas');
    fullCanvas.width = capW;
    fullCanvas.height = capH;
    const fCtx = fullCanvas.getContext('2d');
    fCtx.imageSmoothingEnabled = true;
    fCtx.imageSmoothingQuality = 'high';
    fCtx.drawImage(video, rx, ry, rw, rh, 0, 0, capW, capH);

    const sampleCanvas = document.createElement('canvas');
    sampleCanvas.width = SAMPLE_W;
    sampleCanvas.height = SAMPLE_H;
    const sCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    sCtx.drawImage(fullCanvas, 0, 0, SAMPLE_W, SAMPLE_H);
    const gray = rgbaToGray(sCtx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data);

    return {
      width: capW,
      height: capH,
      gray,
      toPngDataUrl: () => fullCanvas.toDataURL('image/png'),
      toJpgDataUrl: () => fullCanvas.toDataURL('image/jpeg', 0.92),
    };
  }

  /**
   * Browser-side OpenAI-compatible AI helper (STT Whisper + Vision OCR + Structured Handout).
   */
  async function callChatCompletion(baseUrl, apiKey, model, messages) {
    const endpoint = baseUrl.replace(/\/+$/, '').endsWith('/chat/completions')
      ? baseUrl.replace(/\/+$/, '')
      : `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ model, messages, temperature: 0.2 }),
    });
    if (!res.ok) throw new Error(`LLM API HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const data = await res.json();
    return data.choices && data.choices[0] && data.choices[0].message
      ? String(data.choices[0].message.content || '').trim()
      : '';
  }

  async function transcribeAudioBlob(audioBlob, config, onStatus) {
    const sttBase = (config.sttBaseUrl || config.llmBaseUrl || '').replace(/\/+$/, '');
    const sttKey = config.sttApiKey || config.llmApiKey || '';
    const sttModel = config.sttModel || 'whisper-1';
    if (!sttBase || !sttKey || !audioBlob || audioBlob.size < 1000) return [];

    if (onStatus) onStatus(`正在调用语音转写 API (${sttModel})...`);
    const form = new FormData();
    form.append('file', audioBlob, 'lecture_audio.webm');
    form.append('model', sttModel);
    form.append('response_format', 'verbose_json');

    const endpoint = sttBase.endsWith('/audio/transcriptions') ? sttBase : `${sttBase}/audio/transcriptions`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { Authorization: `Bearer ${sttKey}` },
      body: form,
    });
    if (!res.ok) throw new Error(`语音转写 HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json = await res.json();
    if (Array.isArray(json.segments) && json.segments.length) {
      return json.segments.map((s) => ({
        start: Number(s.start) || 0,
        end: Number(s.end) || 0,
        text: String(s.text || '').trim(),
      })).filter((s) => s.text);
    }
    return json.text ? [{ start: 0, end: 999999, text: String(json.text).trim() }] : [];
  }

  async function enrichSlidesInBrowser(slides, config, onStatus) {
    const llmBase = (config.llmBaseUrl || '').trim();
    const llmKey = (config.llmApiKey || '').trim();
    const llmModel = (config.llmModel || '').trim();
    let overallSummary = '';
    if (!llmBase || !llmModel) return { slides, overallSummary };

    if (config.enableVisionOcr) {
      for (let i = 0; i < slides.length; i++) {
        if (onStatus) onStatus(`AI 正在识别第 ${i + 1}/${slides.length} 页课件与板书文字...`);
        try {
          const txt = await callChatCompletion(llmBase, llmKey, llmModel, [{
            role: 'user',
            content: [
              { type: 'text', text: '请准确提取这页上课PPT/板书中的标题、正文要点与公式（公式用LaTeX表示），仅输出清晰Markdown文本。' },
              { type: 'image_url', image_url: { url: slides[i].jpgDataUrl || slides[i].pngDataUrl } },
            ],
          }]);
          if (txt) slides[i].ocrText = txt;
        } catch {}
      }
    }

    const batchSize = 5;
    for (let start = 0; start < slides.length; start += batchSize) {
      const slice = slides.slice(start, start + batchSize);
      if (!slice.some((s) => s.ocrText || s.transcript)) continue;
      if (onStatus) onStatus(`AI 正在整理第 ${start + 1}-${Math.min(slides.length, start + batchSize)} 页讲义要点...`);
      const prompt = slice.map((s) => (
        `=== SLIDE ${s.id} (${s.timeRange || s.timestamp}) ===\n` +
        (s.ocrText ? `[课件文字]\n${s.ocrText}\n` : '') +
        (s.transcript ? `[老师口述]\n${s.transcript}\n` : '')
      )).join('\n');
      try {
        const reply = await callChatCompletion(llmBase, llmKey, llmModel, [
          { role: 'system', content: '你是专业的大学助教，请将课堂PPT和老师讲解整理为精炼复习讲义。严格返回JSON数组：[{"id":1,"title":"简短页标题","summary":"本页核心知识点（Markdown列表）"}]，不要其他文字。' },
          { role: 'user', content: prompt },
        ]);
        const m = reply.match(/\[[\s\S]*\]/);
        if (m) {
          for (const item of JSON.parse(m[0])) {
            const target = slides.find((x) => x.id === Number(item.id));
            if (target) {
              if (item.title) target.aiTitle = String(item.title).trim();
              if (item.summary) target.aiSummary = String(item.summary).trim();
            }
          }
        }
      } catch {}
    }

    const digest = slides
      .filter((s) => s.aiTitle || s.aiSummary || s.transcript || s.ocrText)
      .map((s) => `第${s.id}页 ${s.aiTitle || ''}: ${(s.aiSummary || s.ocrText || s.transcript).slice(0, 260)}`)
      .join('\n');

    if (digest) {
      if (onStatus) onStatus('AI 正在生成整节课总览与复习思考题...');
      try {
        overallSummary = await callChatCompletion(llmBase, llmKey, llmModel, [
          { role: 'system', content: '请根据以下逐页课堂内容，生成「课程总览、核心知识框架、关键公式/概念、3道复习思考题」（中文 Markdown）。' },
          { role: 'user', content: digest.slice(0, 12000) },
        ]);
      } catch {}
    }

    return { slides, overallSummary };
  }

  /**
   * Coarse-to-fine adaptive binary-jump slide extraction for seekable videos (100x-300x speed).
   * Jumps `coarseStepSec` at a time; when a slide change is detected, binary-searches
   * the transition interval to land cleanly on the post-transition slide frame.
   */
  async function extractSlidesBinaryJump({
    duration,
    seekAndCapture,
    classroomMode = false,
    threshold = classroomMode ? 0.14 : 0.045,
    coarseStepSec = 6,
    mergeAnimations = true,
    onSlide,
    onProgress,
    shouldStop = () => false,
  }) {
    const step = Math.max(1.5, Number(coarseStepSec) || 6);
    const slides = [];
    let seekCount = 0;

    async function sampleAt(sec) {
      seekCount++;
      const clamped = Math.max(0, Math.min(Math.max(0, duration - 0.05), sec));
      return await seekAndCapture(clamped);
    }

    const first = await sampleAt(Math.min(0.5, duration * 0.1));
    if (!first) return { slides, seekCount };

    let lastCommitted = { ...first, startSec: 0, endSec: duration, captureSec: Math.min(0.5, duration * 0.1) };
    slides.push(lastCommitted);
    if (onSlide) onSlide(slides.length, false);

    let prevT = lastCommitted.captureSec;
    let prevCap = first;

    for (let t = prevT + step; t < duration; t += step) {
      if (shouldStop()) break;
      const sampleT = Math.min(t, Math.max(0, duration - 0.08));
      const currCap = await sampleAt(sampleT);
      if (!currCap) break;

      const diff = frameDiffScore(prevCap.gray, currCap.gray, classroomMode);
      if (diff >= threshold) {
        // Binary refine transition inside (prevT, sampleT) in up to 3 steps (~0.8s precision)
        let lo = prevT;
        let hi = sampleT;
        let bestCap = currCap;
        let bestT = sampleT;

        for (let iter = 0; iter < 3 && (hi - lo) > 1.2; iter++) {
          if (shouldStop()) break;
          const mid = (lo + hi) / 2;
          const midCap = await sampleAt(mid);
          if (!midCap) break;
          if (frameDiffScore(prevCap.gray, midCap.gray, classroomMode) >= threshold) {
            hi = mid;
            bestCap = midCap;
            bestT = mid;
          } else {
            lo = mid;
          }
        }

        // Settle slightly after transition edge so fade animations finish
        const cleanT = Math.min(sampleT, bestT + (classroomMode ? 0.6 : 0.35));
        const finalCap = cleanT > bestT + 0.15 ? (await sampleAt(cleanT) || bestCap) : bestCap;
        const finalDiff = frameDiffScore(lastCommitted.gray, finalCap.gray, classroomMode);

        if (finalDiff >= threshold) {
          if (mergeAnimations && !classroomMode && isIncrementalBuild(lastCommitted.gray, finalCap.gray)) {
            lastCommitted.gray = finalCap.gray;
            lastCommitted.width = finalCap.width;
            lastCommitted.height = finalCap.height;
            lastCommitted.pngDataUrl = finalCap.toPngDataUrl ? finalCap.toPngDataUrl() : finalCap.pngDataUrl;
            lastCommitted.jpgDataUrl = finalCap.toJpgDataUrl ? finalCap.toJpgDataUrl() : finalCap.jpgDataUrl;
            lastCommitted.captureSec = cleanT;
            if (onSlide) onSlide(slides.length, true);
          } else {
            lastCommitted.endSec = bestT;
            lastCommitted = {
              gray: finalCap.gray,
              width: finalCap.width,
              height: finalCap.height,
              pngDataUrl: finalCap.toPngDataUrl ? finalCap.toPngDataUrl() : finalCap.pngDataUrl,
              jpgDataUrl: finalCap.toJpgDataUrl ? finalCap.toJpgDataUrl() : finalCap.jpgDataUrl,
              startSec: bestT,
              endSec: duration,
              captureSec: cleanT,
            };
            slides.push(lastCommitted);
            if (onSlide) onSlide(slides.length, false);
          }
        }

        prevT = sampleT;
        prevCap = currCap;
      } else {
        prevT = sampleT;
        prevCap = currCap;
      }

      if (onProgress) {
        onProgress(Math.min(96, Math.round((sampleT / duration) * 95)), slides.length, seekCount);
      }
    }

    // Ensure first slide also has materialized data URLs
    if (slides[0] && !slides[0].pngDataUrl && slides[0].toPngDataUrl) {
      slides[0].pngDataUrl = slides[0].toPngDataUrl();
      slides[0].jpgDataUrl = slides[0].toJpgDataUrl();
    }

    return { slides, seekCount };
  }

  const api = {
    SAMPLE_W,
    SAMPLE_H,
    rgbaToGray,
    frameDiffScore,
    isIncrementalBuild,
    captureVideoRegion,
    extractSlidesBinaryJump,
    transcribeAudioBlob,
    enrichSlidesInBrowser,
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else global.LectureSlideEngine = api;
})(typeof window !== 'undefined' ? window : globalThis);
