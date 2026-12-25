'use strict';

const fs = require('node:fs');
const { formatTimestamp } = require('./ffmpeg');

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Generate a clean, study-ready Markdown lecture handout (`handout.md`).
 */
function buildMarkdownHandout(jobData) {
  const activeSlides = (jobData.slides || []).filter((s) => s.selected !== false);
  const title = jobData.title || '课程讲义与 PPT 整理';
  const duration = jobData.videoInfo ? formatTimestamp(jobData.videoInfo.duration) : '';

  const lines = [];
  lines.push(`# ${title}`);
  lines.push('');
  lines.push(`> 整理自课程视频（共 **${activeSlides.length}** 页 PPT${duration ? `，视频时长 ${duration}` : ''}，识别模式：${jobData.mode === 'classroom' ? '教室录播' : '网课录屏'}）`);
  lines.push('');

  if (jobData.overallSummary) {
    lines.push('## 课程总览与核心要点');
    lines.push('');
    lines.push(jobData.overallSummary.trim());
    lines.push('');
  }

  lines.push('## 目录');
  lines.push('');
  activeSlides.forEach((s, idx) => {
    const n = idx + 1;
    const heading = s.aiTitle ? `第 ${n} 页：${s.aiTitle}` : `第 ${n} 页（${s.timestamp}）`;
    lines.push(`- [${heading}](#slide-${n}) — \`${s.timeRange || s.timestamp}\``);
  });
  lines.push('');
  lines.push('---');
  lines.push('');

  activeSlides.forEach((s, idx) => {
    const n = idx + 1;
    const heading = s.aiTitle ? `第 ${n} 页：${s.aiTitle}` : `第 ${n} 页`;
    lines.push(`<a id="slide-${n}"></a>`);
    lines.push(`## ${heading} \`${s.timeRange || s.timestamp}\``);
    lines.push('');
    lines.push(`![Slide ${n}](./slides/${s.fileName})`);
    lines.push('');

    if (s.aiSummary) {
      lines.push('### 讲义要点整理');
      lines.push('');
      lines.push(s.aiSummary.trim());
      lines.push('');
    }
    if (s.ocrText) {
      lines.push('### 课件 / 板书文字');
      lines.push('');
      lines.push(s.ocrText.trim());
      lines.push('');
    }
    if (s.transcript) {
      lines.push('### 老师口述讲解');
      lines.push('');
      lines.push(s.transcript.trim());
      lines.push('');
    }
    lines.push('---');
    lines.push('');
  });

  return lines.join('\n');
}

/**
 * Generate a self-contained, printable HTML handout (`handout.html`) with embedded
 * slide images, clickable TOC, and print-to-PDF layout styling.
 */
function buildHtmlHandout(jobData) {
  const activeSlides = (jobData.slides || []).filter((s) => s.selected !== false);
  const title = jobData.title || '课程讲义与 PPT 整理';
  const duration = jobData.videoInfo ? formatTimestamp(jobData.videoInfo.duration) : '';

  const tocHtml = activeSlides
    .map((s, idx) => {
      const n = idx + 1;
      const label = s.aiTitle ? `${n}. ${escapeHtml(s.aiTitle)}` : `第 ${n} 页 (${escapeHtml(s.timestamp)})`;
      return `<li><a href="#slide-${n}">${label}</a></li>`;
    })
    .join('\n');

  const slidesHtml = activeSlides
    .map((s, idx) => {
      const n = idx + 1;
      const b64 = fs.readFileSync(s.filePath).toString('base64');
      const heading = s.aiTitle ? `第 ${n} 页：${escapeHtml(s.aiTitle)}` : `第 ${n} 页`;

      const blocks = [];
      if (s.aiSummary) {
        blocks.push(`<div class="note-box ai"><h4>讲义要点整理</h4><div class="pre">${escapeHtml(s.aiSummary)}</div></div>`);
      }
      if (s.ocrText) {
        blocks.push(`<div class="note-box ocr"><h4>课件 / 板书文字</h4><div class="pre">${escapeHtml(s.ocrText)}</div></div>`);
      }
      if (s.transcript) {
        blocks.push(`<div class="note-box transcript"><h4>老师口述讲解</h4><div class="pre">${escapeHtml(s.transcript)}</div></div>`);
      }
      if (blocks.length === 0) {
        blocks.push(`<p class="empty-note">（本页暂无文字讲义，可导入字幕或配置 AI 后自动生成）</p>`);
      }

      return `
      <article class="slide-section" id="slide-${n}">
        <div class="slide-head">
          <h2>${heading}</h2>
          <span class="time-pill">${escapeHtml(s.timeRange || s.timestamp)}</span>
        </div>
        <img class="slide-img" src="data:image/png;base64,${b64}" alt="Slide ${n}" loading="lazy" />
        ${blocks.join('\n')}
      </article>`;
    })
    .join('\n');

  const summaryHtml = jobData.overallSummary
    ? `<section class="summary-card"><h2>课程总览与重点复习</h2><div class="pre">${escapeHtml(jobData.overallSummary)}</div></section>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    :root { --bg: #f8fafc; --card: #ffffff; --text: #0f172a; --muted: #475569; --border: #e2e8f0; --accent: #0284c7; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; background: var(--bg); color: var(--text); line-height: 1.65; }
    .layout { display: grid; grid-template-columns: 260px 1fr; max-width: 1240px; margin: 0 auto; gap: 28px; padding: 28px 20px; }
    aside { position: sticky; top: 20px; align-self: start; background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 18px; max-height: calc(100vh - 40px); overflow-y: auto; }
    aside h3 { margin: 0 0 10px; font-size: 14px; color: var(--muted); text-transform: uppercase; letter-spacing: 0.04em; }
    aside ul { list-style: none; padding: 0; margin: 0; }
    aside li { margin: 6px 0; font-size: 13px; }
    aside a { color: var(--text); text-decoration: none; display: block; padding: 4px 8px; border-radius: 6px; }
    aside a:hover { background: #e0f2fe; color: var(--accent); }
    main h1 { margin: 0 0 6px; font-size: 28px; }
    .subtitle { color: var(--muted); font-size: 14px; margin-bottom: 22px; }
    .print-btn { float: right; background: var(--accent); color: #fff; border: none; border-radius: 8px; padding: 8px 14px; font-size: 13px; cursor: pointer; font-weight: 600; }
    .summary-card, .slide-section { background: var(--card); border: 1px solid var(--border); border-radius: 14px; padding: 22px; margin-bottom: 22px; }
    .slide-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 14px; }
    .slide-head h2 { margin: 0; font-size: 19px; }
    .time-pill { font-size: 12px; background: #e0f2fe; color: #0369a1; padding: 4px 10px; border-radius: 999px; font-weight: 600; white-space: nowrap; }
    .slide-img { width: 100%; border-radius: 10px; border: 1px solid var(--border); display: block; margin-bottom: 14px; }
    .note-box { border-left: 4px solid var(--accent); background: #f8fafc; padding: 12px 16px; border-radius: 0 10px 10px 0; margin-top: 10px; }
    .note-box.ai { border-left-color: #10b981; background: #f0fdf4; }
    .note-box.ocr { border-left-color: #8b5cf6; background: #f5f3ff; }
    .note-box h4 { margin: 0 0 6px; font-size: 13px; color: var(--muted); }
    .pre { white-space: pre-wrap; font-size: 14px; }
    .empty-note { color: #94a3b8; font-size: 13px; margin: 0; }
    @media (max-width: 860px) { .layout { grid-template-columns: 1fr; } aside { position: static; max-height: none; } }
    @media print { aside, .print-btn { display: none !important; } .layout { display: block; padding: 0; } .slide-section { break-inside: avoid; border: none; border-bottom: 1px solid #cbd5e1; border-radius: 0; } }
  </style>
</head>
<body>
  <div class="layout">
    <aside>
      <h3>讲义目录 (${activeSlides.length} 页)</h3>
      <ul>${tocHtml}</ul>
    </aside>
    <main>
      <button class="print-btn" onclick="window.print()">打印 / 另存为 PDF</button>
      <h1>${escapeHtml(title)}</h1>
      <div class="subtitle">共 ${activeSlides.length} 页 PPT${duration ? ` · 视频时长 ${escapeHtml(duration)}` : ''} · Generated by Lecture2PPT</div>
      ${summaryHtml}
      ${slidesHtml}
    </main>
  </div>
</body>
</html>`;
}

module.exports = { buildMarkdownHandout, buildHtmlHandout };
