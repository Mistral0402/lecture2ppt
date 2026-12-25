(function () {
  'use strict';

  if (window.__lecture2pptScannerActive) return;
  window.__lecture2pptScannerActive = true;

  const Engine = window.LectureSlideEngine;
  const Exporters = window.LectureExporters;

  function findBestVideo() {
    const candidates = [];
    const collect = (doc) => {
      try {
        doc.querySelectorAll('video').forEach((v) => {
          const rect = v.getBoundingClientRect();
          const area = (v.videoWidth || rect.width) * (v.videoHeight || rect.height);
          if (v.duration && isFinite(v.duration) && v.duration > 1 && area > 0) {
            candidates.push({ video: v, area, rect });
          }
        });
        doc.querySelectorAll('iframe').forEach((fr) => {
          try {
            if (fr.contentDocument) collect(fr.contentDocument);
          } catch {}
        });
      } catch {}
    };
    collect(document);
    candidates.sort((a, b) => b.area - a.area);
    return candidates[0] ? candidates[0].video : null;
  }

  function createHud(onStop) {
    const hud = document.createElement('div');
    hud.id = 'l2p-floating-hud';
    hud.style.cssText = [
      'position:fixed', 'top:16px', 'right:16px', 'z-index:2147483647',
      'background:rgba(15,23,42,0.94)', 'color:#f8fafc', 'border:1px solid #38bdf8',
      'border-radius:14px', 'padding:12px 16px', 'font-family:-apple-system,Segoe UI,PingFang SC,sans-serif',
      'font-size:13px', 'box-shadow:0 12px 32px rgba(0,0,0,0.45)', 'display:flex',
      'align-items:center', 'gap:12px', 'backdrop-filter:blur(8px)',
    ].join(';');

    const text = document.createElement('span');
    text.textContent = '⚡ Lecture2PPT 正在初始化极速跳帧...';

    const stopBtn = document.createElement('button');
    stopBtn.textContent = '停止并导出';
    stopBtn.style.cssText = 'background:#ef4444;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:600;cursor:pointer;font-size:12px;';
    stopBtn.onclick = onStop;

    hud.append(text, stopBtn);
    document.documentElement.appendChild(hud);
    return {
      update: (msg) => { text.textContent = msg; },
      remove: () => hud.remove(),
    };
  }

  function cropTabScreenshot(tabDataUrl, rect) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const dpr = img.width / window.innerWidth;
        const sx = Math.max(0, Math.round(rect.left * dpr));
        const sy = Math.max(0, Math.round(rect.top * dpr));
        const sw = Math.min(img.width - sx, Math.max(32, Math.round(rect.width * dpr)));
        const sh = Math.min(img.height - sy, Math.max(32, Math.round(rect.height * dpr)));

        const capW = sw > 1920 ? 1920 : sw;
        const capH = Math.max(16, Math.round(sh * (capW / sw)));

        const fullCanvas = document.createElement('canvas');
        fullCanvas.width = capW;
        fullCanvas.height = capH;
        const fCtx = fullCanvas.getContext('2d');
        fCtx.drawImage(img, sx, sy, sw, sh, 0, 0, capW, capH);

        const sCanvas = document.createElement('canvas');
        sCanvas.width = Engine.SAMPLE_W;
        sCanvas.height = Engine.SAMPLE_H;
        const sCtx = sCanvas.getContext('2d', { willReadFrequently: true });
        sCtx.drawImage(fullCanvas, 0, 0, Engine.SAMPLE_W, Engine.SAMPLE_H);
        const gray = Engine.rgbaToGray(sCtx.getImageData(0, 0, Engine.SAMPLE_W, Engine.SAMPLE_H).data);

        resolve({
          width: capW,
          height: capH,
          gray,
          pngDataUrl: fullCanvas.toDataURL('image/png'),
          jpgDataUrl: fullCanvas.toDataURL('image/jpeg', 0.92),
        });
      };
      img.onerror = reject;
      img.src = tabDataUrl;
    });
  }

  async function captureViaExtensionTab(video) {
    // Respect Chrome's MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2/sec)
    const now = Date.now();
    const wait = Math.max(0, 560 - (now - (captureViaExtensionTab.lastCall || 0)));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    captureViaExtensionTab.lastCall = Date.now();

    const resp = await new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: 'CAPTURE_VISIBLE_TAB' }, resolve);
    });
    if (!resp || !resp.ok) throw new Error((resp && resp.error) || '截图失败');
    const rect = video.getBoundingClientRect();
    return await cropTabScreenshot(resp.dataUrl, rect);
  }

  window.__runLecture2PptFastScan = async function (opts) {
    const video = findBestVideo();
    if (!video) {
      window.__lecture2pptScannerActive = false;
      alert('未在当前页面检测到正在加载的 HTML5 视频播放器，请先点击播放视频后再试。');
      return;
    }

    let stopped = false;
    const hud = createHud(() => { stopped = true; });

    const origTime = video.currentTime;
    const origMuted = video.muted;
    const origPaused = video.paused;
    const duration = video.duration;
    const classroomMode = opts.mode === 'classroom';
    const coarseStepSec = Number(opts.stepSec) || 6;
    const mergeAnimations = opts.mergeAnimations !== false;
    const threshold = classroomMode ? 0.14 : 0.045;

    let useTabFallback = false;
    let captureMethod = 'canvas';
    const t0 = performance.now();

    try {
      video.pause();
      video.muted = true;

      const seekAndCapture = async (sec) => {
        video.currentTime = Math.max(0, Math.min(duration - 0.05, sec));
        await new Promise((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            video.removeEventListener('seeked', onSeeked);
            requestAnimationFrame(() => requestAnimationFrame(resolve));
          };
          const onSeeked = () => done();
          video.addEventListener('seeked', onSeeked, { once: true });
          setTimeout(done, 1200);
        });

        if (!useTabFallback) {
          try {
            const cap = Engine.captureVideoRegion(video, null, 1920);
            // Force a test read to verify canvas is not CORS-tainted
            return {
              width: cap.width,
              height: cap.height,
              gray: cap.gray,
              toPngDataUrl: cap.toPngDataUrl,
              toJpgDataUrl: cap.toJpgDataUrl,
            };
          } catch {
            useTabFallback = true;
            captureMethod = 'tab-screenshot';
            hud.update('⚡ 检测到跨域视频源，已自动切换为无跨域截图引擎...');
          }
        }
        return await captureViaExtensionTab(video);
      };

      const res = await Engine.extractSlidesBinaryJump({
        duration,
        seekAndCapture,
        classroomMode,
        threshold,
        coarseStepSec: useTabFallback ? Math.max(coarseStepSec, 10) : coarseStepSec,
        mergeAnimations,
        shouldStop: () => stopped,
        onProgress: (pct, count, seeks) => {
          const elapsed = Math.max(0.1, (performance.now() - t0) / 1000);
          const effSpeed = Math.round(((pct / 100) * duration) / elapsed);
          hud.update(`⚡ 极速提取 ${pct}%（等效 ${effSpeed}× 倍速 · 已抓 ${count} 页 · 跳帧 ${seeks} 次）`);
        },
      });

      const finalSlides = res.slides.map((raw, idx) => {
        const id = idx + 1;
        const ts = Exporters.formatTimestamp(raw.captureSec);
        return {
          id,
          fileName: `slide_${String(id).padStart(3, '0')}_${ts.replace(/:/g, '-')}.png`,
          pngDataUrl: raw.pngDataUrl,
          jpgDataUrl: raw.jpgDataUrl,
          width: raw.width,
          height: raw.height,
          startSec: raw.startSec,
          endSec: raw.endSec,
          timestamp: ts,
          timeRange: `${Exporters.formatTimestamp(raw.startSec)} - ${Exporters.formatTimestamp(raw.endSec)}`,
          ocrText: '',
          transcript: '',
          aiTitle: '',
          aiSummary: '',
          selected: true,
        };
      });

      const elapsedSec = Math.round(((performance.now() - t0) / 1000) * 10) / 10;
      hud.update(`✅ 完成！共 ${finalSlides.length} 页（耗时 ${elapsedSec}s），正在打开整理导出页...`);

      await new Promise((resolve) => {
        chrome.runtime.sendMessage({
          type: 'STORE_SESSION_AND_OPEN',
          title: (document.title || '课程PPT').slice(0, 60),
          mode: opts.mode || 'online',
          duration,
          captureMethod,
          elapsedSec,
          slides: finalSlides,
        }, resolve);
      });
    } finally {
      video.currentTime = origTime;
      video.muted = origMuted;
      if (!origPaused) video.play().catch(() => {});
      setTimeout(() => hud.remove(), 1200);
      window.__lecture2pptScannerActive = false;
    }
  };
})();
