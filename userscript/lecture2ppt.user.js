// ==UserScript==
// @name         Lecture2PPT — 网课 & 录播极速提取 PPT 与讲义
// @namespace    https://github.com/Mistral0402/lecture2ppt
// @version      1.3.0
// @description  在任意已登录的网课或学校内网视频页面一键极速跳帧抓取 PPT（最高百倍速），自动合并动画去重并导出 PPTX / PDF / 图文讲义。
// @author       Mistral0402
// @license      MIT
// @match        *://*/*
// @require      https://mistral0402.github.io/lecture2ppt/browser-exporters.js
// @require      https://mistral0402.github.io/lecture2ppt/slide-engine.js
// @require      https://mistral0402.github.io/lecture2ppt/bookmarklet-runner.js
// @downloadURL  https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js
// @updateURL    https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js
// @grant        GM_registerMenuCommand
// ==/UserScript==

(function () {
  'use strict';

  if (window.top !== window.self) return;
  if (location.hostname === 'mistral0402.github.io') return;

  const Runner = window.Lecture2PptRunner;
  if (!Runner) return;

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('⚡ 极速提取当前页面课程 PPT', () => {
      Runner.runScannerPanel();
    });
  }

  let dismissed = false;
  let fab = null;

  function mountFabIfVideoReady() {
    if (dismissed || fab) return;
    const video = Runner.findBestVideo();
    if (!video || video.duration < 5) return;

    fab = document.createElement('div');
    fab.id = 'l2p-userscript-fab';
    fab.style.cssText = [
      'position:fixed', 'right:18px', 'bottom:22px', 'z-index:2147483640',
      'display:inline-flex', 'align-items:center', 'gap:6px',
      'background:rgba(15,23,42,0.92)', 'color:#f8fafc',
      'border:1px solid rgba(56,189,248,0.65)', 'border-radius:999px',
      'padding:7px 12px', 'font-family:-apple-system,Segoe UI,PingFang SC,sans-serif',
      'font-size:12px', 'font-weight:700', 'box-shadow:0 8px 24px rgba(0,0,0,0.35)',
      'backdrop-filter:blur(6px)',
    ].join(';');

    const btn = document.createElement('button');
    btn.textContent = '⚡ 提取 PPT';
    btn.style.cssText = 'background:none;border:none;color:#38bdf8;font-weight:700;cursor:pointer;font-size:12px;padding:0;';
    btn.onclick = () => Runner.runScannerPanel();

    const closeBtn = document.createElement('button');
    closeBtn.textContent = '×';
    closeBtn.title = '本次隐藏';
    closeBtn.style.cssText = 'background:none;border:none;color:#64748b;cursor:pointer;font-size:14px;padding:0 0 0 2px;line-height:1;';
    closeBtn.onclick = () => {
      dismissed = true;
      fab.remove();
      fab = null;
    };

    fab.append(btn, closeBtn);
    document.documentElement.appendChild(fab);
  }

  setTimeout(mountFabIfVideoReady, 1500);
  const timer = setInterval(() => {
    if (dismissed || fab) {
      clearInterval(timer);
      return;
    }
    mountFabIfVideoReady();
  }, 3000);
})();
