'use strict';

const Exporters = window.LectureExporters;
const Engine = window.LectureSlideEngine;

let session = null;
let overallSummary = '';

const metaLine = document.getElementById('metaLine');
const titleInput = document.getElementById('titleInput');
const grid = document.getElementById('grid');
const summaryWrap = document.getElementById('summaryWrap');
const summaryInput = document.getElementById('summaryInput');

function render() {
  if (!session) return;
  const active = session.slides.filter((s) => s.selected !== false).length;
  const speed = session.elapsedSec > 0 ? Math.max(1, Math.round(session.duration / session.elapsedSec)) : 1;
  metaLine.textContent = `共提取 ${session.slides.length} 页（已选 ${active} 页） · 耗时 ${session.elapsedSec}s（等效 ${speed}× 倍速） · 引擎：${session.captureMethod}`;

  if (overallSummary) {
    summaryWrap.style.display = 'block';
    summaryInput.value = overallSummary;
  }

  grid.innerHTML = '';
  session.slides.forEach((s) => {
    const card = document.createElement('div');
    card.className = 'card' + (s.selected === false ? ' excluded' : '');
    card.innerHTML = `
      <img src="${s.jpgDataUrl || s.pngDataUrl}" alt="Slide ${s.id}" loading="lazy" />
      <div class="body">
        <div class="row">
          <label><input type="checkbox" class="chk" ${s.selected !== false ? 'checked' : ''} /> 第 ${s.id} 页</label>
          <span class="ts">${s.timeRange || s.timestamp}</span>
        </div>
        <input class="t-inp" type="text" placeholder="本页主题标题（可选）" />
        <textarea class="n-inp" placeholder="讲义要点 / 老师口述备注"></textarea>
      </div>`;
    const chk = card.querySelector('.chk');
    const tInp = card.querySelector('.t-inp');
    const nInp = card.querySelector('.n-inp');
    tInp.value = s.aiTitle || '';
    nInp.value = s.aiSummary || s.transcript || s.ocrText || '';
    chk.onchange = () => { s.selected = chk.checked; card.classList.toggle('excluded', !s.selected); render(); };
    tInp.oninput = () => { s.aiTitle = tInp.value; };
    nInp.oninput = () => { if (s.aiSummary) s.aiSummary = nInp.value; else s.transcript = nInp.value; };
    grid.appendChild(card);
  });
}

document.getElementById('srtInput').onchange = async (e) => {
  const f = e.target.files[0];
  if (!f || !session) return;
  const txt = await f.text();
  Exporters.alignTranscriptToSlides(session.slides, Exporters.parseSubtitles(txt));
  render();
  alert('字幕已按时间轴自动对齐到每一页 PPT！');
};

document.getElementById('aiBtn').onclick = async (e) => {
  if (!session) return;
  const cfg = {
    llmBaseUrl: document.getElementById('llmBaseUrl').value.trim(),
    llmApiKey: document.getElementById('llmApiKey').value.trim(),
    llmModel: document.getElementById('llmModel').value.trim(),
    enableVisionOcr: document.getElementById('visionChk').checked,
  };
  if (!cfg.llmBaseUrl || !cfg.llmModel) {
    return alert('请先展开下方 AI 配置栏填入大模型 Base URL、API Key 与模型名。');
  }
  const btn = e.target;
  btn.disabled = true;
  try {
    const res = await Engine.enrichSlidesInBrowser(session.slides, cfg, (m) => { metaLine.textContent = m; });
    overallSummary = res.overallSummary || overallSummary;
    render();
  } catch (err) {
    alert(`AI 整理失败：${err.message}`);
  } finally {
    btn.disabled = false;
  }
};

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

document.querySelectorAll('[data-export]').forEach((btn) => {
  btn.onclick = () => {
    if (!session) return;
    const fmt = btn.dataset.export;
    const title = titleInput.value.trim() || session.title || 'lecture';
    const base = title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 60) || 'lecture';
    const jobObj = { title, slides: session.slides, overallSummary: summaryInput.value || overallSummary };

    if (fmt === 'pptx') triggerBlob(new Blob([Exporters.buildPptxBytes(session.slides, title)], { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }), `${base}.pptx`);
    else if (fmt === 'pdf') triggerBlob(new Blob([Exporters.buildPdfBytes(session.slides)], { type: 'application/pdf' }), `${base}.pdf`);
    else if (fmt === 'html') triggerBlob(new Blob([Exporters.buildHtmlHandout(jobObj)], { type: 'text/html;charset=utf-8' }), `${base}_handout.html`);
    else if (fmt === 'md') triggerBlob(new Blob([Exporters.buildMarkdownHandout(jobObj)], { type: 'text/markdown;charset=utf-8' }), `${base}_handout.md`);
    else if (fmt === 'zip') triggerBlob(new Blob([Exporters.buildStudyPackZipBytes(jobObj)], { type: 'application/zip' }), `${base}_study_pack.zip`);
  };
});

const sid = new URLSearchParams(window.location.search).get('session');
chrome.runtime.sendMessage({ type: 'GET_SESSION', sessionId: sid }, (resp) => {
  if (resp && resp.ok && resp.data) {
    session = resp.data;
    titleInput.value = session.title || '课程PPT';
    render();
  } else {
    metaLine.textContent = '未找到扫描会话数据，请重新从课程页面点击插件提取。';
  }
});
