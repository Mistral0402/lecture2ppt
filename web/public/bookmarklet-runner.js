/**
 * Shared floating Fast-Jump Scanner & Review/Export Modal for:
 *   1. Lecture2PPT Bookmarklet (loaded from https://mistral0402.github.io/lecture2ppt/)
 *   2. Lecture2PPT Tampermonkey / Violentmonkey Userscript
 *
 * Zero external dependencies — uses LectureSlideEngine & LectureExporters.
 */
(function (global) {
  'use strict';

  const BASE_URL = 'https://mistral0402.github.io/lecture2ppt';

  function loadScriptOnce(url) {
    return new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = url;
      s.onload = resolve;
      s.onerror = () => reject(new Error(`加载失败（可能受该网站 CSP 策略限制）：${url}`));
      (document.head || document.documentElement).appendChild(s);
    });
  }

  async function ensureCoreLibs() {
    if (!global.LectureExporters) {
      await loadScriptOnce(`${BASE_URL}/browser-exporters.js`);
    }
    if (!global.LectureSlideEngine) {
      await loadScriptOnce(`${BASE_URL}/slide-engine.js`);
    }
  }

  function findBestVideo() {
    const candidates = [];
    const scan = (doc) => {
      try {
        doc.querySelectorAll('video').forEach((v) => {
          const rect = v.getBoundingClientRect();
          const area = (v.videoWidth || rect.width) * (v.videoHeight || rect.height);
          if (v.duration && isFinite(v.duration) && v.duration > 2 && area > 0) {
            candidates.push({ video: v, area });
          }
        });
        doc.querySelectorAll('iframe').forEach((fr) => {
          try { if (fr.contentDocument) scan(fr.contentDocument); } catch {}
        });
      } catch {}
    };
    scan(document);
    candidates.sort((a, b) => b.area - a.area);
    return candidates[0] ? candidates[0].video : null;
  }

  function triggerBlob(blob, filename) {
    const a = document.createElement('a');
    const u = URL.createObjectURL(blob);
    a.href = u;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  }

  function openReviewModal(slides, meta) {
    const Exporters = global.LectureExporters;
    const old = document.getElementById('l2p-review-overlay');
    if (old) old.remove();

    const overlay = document.createElement('div');
    overlay.id = 'l2p-review-overlay';
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:2147483647',
      'background:rgba(2,6,23,0.92)', 'backdrop-filter:blur(8px)',
      'color:#f8fafc', 'font-family:-apple-system,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif',
      'overflow-y:auto', 'padding:24px 20px 60px',
    ].join(';');

    const titleDefault = (document.title || '课程PPT').slice(0, 60);
    const speed = meta.elapsedSec > 0 ? Math.max(1, Math.round(meta.duration / meta.elapsedSec)) : 1;

    overlay.innerHTML = `
      <div style="max-width:1120px;margin:0 auto;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;margin-bottom:16px;">
          <div>
            <h2 style="margin:0;font-size:20px;color:#f8fafc;">⚡ Lecture2PPT 极速提取结果</h2>
            <div id="l2p-modal-meta" style="font-size:13px;color:#7dd3fc;margin-top:4px;">
              共提取 ${slides.length} 页 · 耗时 ${meta.elapsedSec}s（等效 ${speed}× 倍速）
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
            <button data-exp="pptx" style="padding:9px 14px;border:none;border-radius:9px;background:#0ea5e9;color:#fff;font-weight:700;cursor:pointer;">📊 导出 PPTX</button>
            <button data-exp="pdf" style="padding:9px 14px;border:1px solid #334155;border-radius:9px;background:#1e293b;color:#fff;font-weight:600;cursor:pointer;">📄 导出 PDF</button>
            <button data-exp="html" style="padding:9px 14px;border:none;border-radius:9px;background:linear-gradient(135deg,#7c3aed,#0ea5e9);color:#fff;font-weight:600;cursor:pointer;">📖 HTML 讲义</button>
            <button data-exp="md" style="padding:9px 14px;border:1px solid #334155;border-radius:9px;background:#1e293b;color:#fff;font-weight:600;cursor:pointer;">📝 Markdown</button>
            <button data-exp="zip" style="padding:9px 14px;border:none;border-radius:9px;background:linear-gradient(135deg,#059669,#10b981);color:#fff;font-weight:700;cursor:pointer;">📦 全套 ZIP</button>
            <button id="l2p-close-modal" style="padding:9px 12px;border:1px solid #475569;border-radius:9px;background:#0f172a;color:#cbd5e1;cursor:pointer;">✕ 关闭</button>
          </div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:10px;align-items:center;background:#111827;border:1px solid #334155;border-radius:12px;padding:12px;margin-bottom:16px;">
          <input id="l2p-title-inp" type="text" value="" placeholder="课程标题" style="flex:1;min-width:200px;background:#0b1120;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:8px 10px;font-size:13px;" />
          <label style="font-size:12px;color:#94a3b8;">导入字幕对齐讲义 (.srt/.vtt)：<input id="l2p-srt-inp" type="file" accept=".srt,.vtt,.txt" style="color:#cbd5e1;" /></label>
        </div>
        <div id="l2p-slide-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:14px;"></div>
      </div>`;

    document.documentElement.appendChild(overlay);
    const titleInp = overlay.querySelector('#l2p-title-inp');
    titleInp.value = titleDefault;
    const grid = overlay.querySelector('#l2p-slide-grid');
    const metaEl = overlay.querySelector('#l2p-modal-meta');

    function renderGrid() {
      const active = slides.filter((s) => s.selected !== false).length;
      metaEl.textContent = `共提取 ${slides.length} 页（已选 ${active} 页） · 耗时 ${meta.elapsedSec}s（等效 ${speed}× 倍速）`;
      grid.innerHTML = '';
      slides.forEach((s) => {
        const card = document.createElement('div');
        card.style.cssText = `background:#111827;border:1px solid #334155;border-radius:12px;overflow:hidden;opacity:${s.selected === false ? '0.42' : '1'};`;
        card.innerHTML = `
          <img src="${s.jpgDataUrl || s.pngDataUrl}" style="width:100%;aspect-ratio:16/9;object-fit:contain;background:#020617;display:block;" />
          <div style="padding:10px;display:flex;flex-direction:column;gap:6px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px;">
              <label style="cursor:pointer;display:flex;align-items:center;gap:6px;"><input type="checkbox" class="c" ${s.selected !== false ? 'checked' : ''} /> 第 ${s.id} 页</label>
              <span style="font-size:11px;color:#7dd3fc;background:rgba(14,165,233,0.16);padding:2px 8px;border-radius:999px;">${s.timeRange || s.timestamp}</span>
            </div>
            <input class="t" type="text" placeholder="本页主题标题（可选）" style="width:100%;background:#0b1120;color:#f8fafc;border:1px solid #334155;border-radius:7px;padding:6px 8px;font-size:12px;" />
            <textarea class="n" placeholder="讲义要点 / 老师讲解备注" style="width:100%;min-height:54px;background:#0b1120;color:#f8fafc;border:1px solid #334155;border-radius:7px;padding:6px 8px;font-size:12px;resize:vertical;"></textarea>
          </div>`;
        const chk = card.querySelector('.c');
        const t = card.querySelector('.t');
        const n = card.querySelector('.n');
        t.value = s.aiTitle || '';
        n.value = s.aiSummary || s.transcript || s.ocrText || '';
        chk.onchange = () => { s.selected = chk.checked; renderGrid(); };
        t.oninput = () => { s.aiTitle = t.value; };
        n.oninput = () => { s.transcript = n.value; };
        grid.appendChild(card);
      });
    }

    overlay.querySelector('#l2p-srt-inp').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      Exporters.alignTranscriptToSlides(slides, Exporters.parseSubtitles(await f.text()));
      renderGrid();
      alert('字幕已按时间轴自动对齐到每一页 PPT！');
    };

    overlay.querySelectorAll('[data-exp]').forEach((btn) => {
      btn.onclick = () => {
        const fmt = btn.dataset.exp;
        const title = titleInp.value.trim() || titleDefault;
        const base = title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) || 'lecture';
        const job = { title, slides, overallSummary: '' };
        if (fmt === 'pptx') triggerBlob(new Blob([Exporters.buildPptxBytes(slides, title)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), `${base}.pptx`);
        else if (fmt === 'pdf') triggerBlob(new Blob([Exporters.buildPdfBytes(slides)], { type: 'application/pdf' }), `${base}.pdf`);
        else if (fmt === 'html') triggerBlob(new Blob([Exporters.buildHtmlHandout(job)], { type: 'text/html;charset=utf-8' }), `${base}_handout.html`);
        else if (fmt === 'md') triggerBlob(new Blob([Exporters.buildMarkdownHandout(job)], { type: 'text/markdown;charset=utf-8' }), `${base}_handout.md`);
        else if (fmt === 'zip') triggerBlob(new Blob([Exporters.buildStudyPackZipBytes(job)], { type: 'application/zip' }), `${base}_study_pack.zip`);
      };
    });

    overlay.querySelector('#l2p-close-modal').onclick = () => overlay.remove();
    renderGrid();
  }

  async function runScannerPanel() {
    try {
      await ensureCoreLibs();
    } catch (err) {
      alert(`${err.message}\n\n提示：该网站限制外部脚本加载，请安装 Lecture2PPT 油猴脚本或 Chrome/Edge 插件即可正常使用！`);
      return;
    }

    const video = findBestVideo();
    if (!video) {
      alert('未检测到当前页面的视频播放器，请先点一下播放让视频开始加载后再试。');
      return;
    }

    const oldPanel = document.getElementById('l2p-quick-panel');
    if (oldPanel) oldPanel.remove();

    const Exporters = global.LectureExporters;
    const Engine = global.LectureSlideEngine;

    const panel = document.createElement('div');
    panel.id = 'l2p-quick-panel';
    panel.style.cssText = [
      'position:fixed', 'top:18px', 'right:18px', 'z-index:2147483647', 'width:320px',
      'background:rgba(15,23,42,0.96)', 'color:#f8fafc', 'border:1px solid #38bdf8',
      'border-radius:16px', 'padding:16px', 'font-family:-apple-system,Segoe UI,PingFang SC,sans-serif',
      'box-shadow:0 16px 40px rgba(0,0,0,0.5)', 'backdrop-filter:blur(10px)',
    ].join(';');

    panel.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
        <strong style="font-size:15px;">⚡ Lecture2PPT 极速提取</strong>
        <button id="l2p-p-close" style="background:none;border:none;color:#94a3b8;font-size:16px;cursor:pointer;">✕</button>
      </div>
      <div style="font-size:12px;color:#7dd3fc;margin-bottom:10px;">
        已检测视频：${video.videoWidth || '?'}×${video.videoHeight || '?'} · 时长 ${Exporters.formatTimestamp(video.duration)}
      </div>
      <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">跳帧速度</label>
      <select id="l2p-p-step" style="width:100%;padding:7px;border-radius:8px;background:#0b1120;color:#f8fafc;border:1px solid #334155;font-size:13px;margin-bottom:8px;">
        <option value="6" selected>⚡ 极速智能二分（6s粗跳 · ~100×）</option>
        <option value="12">🚀 超速粗跳（12s粗跳 · ~200×）</option>
        <option value="3">🎯 精细跳帧（3s粗跳 · ~50×）</option>
      </select>
      <label style="display:block;font-size:12px;color:#94a3b8;margin-bottom:4px;">课程模式</label>
      <select id="l2p-p-mode" style="width:100%;padding:7px;border-radius:8px;background:#0b1120;color:#f8fafc;border:1px solid #334155;font-size:13px;margin-bottom:10px;">
        <option value="online" selected>📺 网课录屏（自动合并动画）</option>
        <option value="classroom">🏫 教室实拍录播（抗闪烁与遮挡）</option>
      </select>
      <div id="l2p-p-status" style="font-size:12px;color:#a7f3d0;margin-bottom:10px;display:none;"></div>
      <div style="display:flex;gap:8px;">
        <button id="l2p-p-go" style="flex:1;padding:10px;border:none;border-radius:10px;background:linear-gradient(135deg,#0ea5e9,#10b981);color:#fff;font-weight:700;cursor:pointer;font-size:13px;">🚀 开始极速提取</button>
        <button id="l2p-p-stop" style="display:none;padding:10px 14px;border:none;border-radius:10px;background:#ef4444;color:#fff;font-weight:700;cursor:pointer;font-size:13px;">停止</button>
      </div>`;

    document.documentElement.appendChild(panel);
    panel.querySelector('#l2p-p-close').onclick = () => panel.remove();

    const goBtn = panel.querySelector('#l2p-p-go');
    const stopBtn = panel.querySelector('#l2p-p-stop');
    const statusEl = panel.querySelector('#l2p-p-status');

    goBtn.onclick = async () => {
      let stopped = false;
      goBtn.disabled = true;
      stopBtn.style.display = 'inline-block';
      statusEl.style.display = 'block';
      stopBtn.onclick = () => { stopped = true; };

      const origTime = video.currentTime;
      const origMuted = video.muted;
      const origPaused = video.paused;
      const duration = video.duration;
      const classroomMode = panel.querySelector('#l2p-p-mode').value === 'classroom';
      const stepSec = Number(panel.querySelector('#l2p-p-step').value) || 6;
      const t0 = performance.now();

      try {
        video.pause();
        video.muted = true;

        const seekAndCapture = async (sec) => {
          video.currentTime = Math.max(0, Math.min(duration - 0.05, sec));
          await new Promise((resolve) => {
            let done = false;
            const fin = () => {
              if (done) return;
              done = true;
              video.removeEventListener('seeked', fin);
              requestAnimationFrame(() => requestAnimationFrame(resolve));
            };
            video.addEventListener('seeked', fin, { once: true });
            setTimeout(fin, 1200);
          });
          const cap = Engine.captureVideoRegion(video, null, 1920);
          return {
            width: cap.width,
            height: cap.height,
            gray: cap.gray,
            toPngDataUrl: cap.toPngDataUrl,
            toJpgDataUrl: cap.toJpgDataUrl,
          };
        };

        const res = await Engine.extractSlidesBinaryJump({
          duration,
          seekAndCapture,
          classroomMode,
          threshold: classroomMode ? 0.14 : 0.045,
          coarseStepSec: stepSec,
          mergeAnimations: !classroomMode,
          shouldStop: () => stopped,
          onProgress: (pct, count, seeks) => {
            const elapsed = Math.max(0.1, (performance.now() - t0) / 1000);
            const eff = Math.round(((pct / 100) * duration) / elapsed);
            statusEl.textContent = `⚡ ${pct}% · 等效 ${eff}× 倍速 · 已抓 ${count} 页（跳帧 ${seeks} 次）`;
          },
        });

        const slides = res.slides.map((raw, idx) => {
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
        panel.remove();
        openReviewModal(slides, { duration, elapsedSec });
      } catch (err) {
        const msg = err && err.name === 'SecurityError'
          ? '该网站视频开启了跨域画布保护，无法通过书签/油猴直接读取像素。请使用 Lecture2PPT 的 Chrome/Edge 伴侣插件（支持无跨域截图）或在线网页「捕获课程标签页」模式！'
          : `提取失败：${err.message || err}`;
        statusEl.style.color = '#fecaca';
        statusEl.textContent = msg;
        goBtn.disabled = false;
        stopBtn.style.display = 'none';
      } finally {
        video.currentTime = origTime;
        video.muted = origMuted;
        if (!origPaused) video.play().catch(() => {});
      }
    };
  }

  global.Lecture2PptRunner = { runScannerPanel, findBestVideo, openReviewModal };

  // Auto-launch immediately when invoked via Bookmarklet
  if (global.__L2P_BOOKMARKLET_AUTO__) {
    global.__L2P_BOOKMARKLET_AUTO__ = false;
    runScannerPanel();
  }
})(typeof window !== 'undefined' ? window : globalThis);
