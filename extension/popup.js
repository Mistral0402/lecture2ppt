'use strict';

const videoInfo = document.getElementById('videoInfo');
const startBtn = document.getElementById('startBtn');
let activeTabId = null;

function fmtDur(sec) {
  const s = Math.floor(sec || 0);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

async function probeTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.id) {
    videoInfo.className = 'info-pill warn';
    videoInfo.textContent = '无法读取当前标签页。';
    return;
  }
  activeTabId = tab.id;
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const list = [];
        const scan = (doc) => {
          doc.querySelectorAll('video').forEach((v) => {
            if (v.duration && isFinite(v.duration) && v.duration > 1) {
              list.push({ w: v.videoWidth || 0, h: v.videoHeight || 0, d: v.duration });
            }
          });
          doc.querySelectorAll('iframe').forEach((f) => {
            try { if (f.contentDocument) scan(f.contentDocument); } catch {}
          });
        };
        scan(document);
        list.sort((a, b) => (b.w * b.h) - (a.w * a.h));
        return list[0] || null;
      },
    });

    if (result) {
      videoInfo.textContent = `✅ 已检测到课程视频：${result.w}×${result.h} · 时长 ${fmtDur(result.d)}`;
      startBtn.disabled = false;
    } else {
      videoInfo.className = 'info-pill warn';
      videoInfo.textContent = '未检测到已加载的视频，请先在课程页点一下播放让视频开始缓冲。';
    }
  } catch (err) {
    videoInfo.className = 'info-pill warn';
    videoInfo.textContent = '当前页面不支持注入（请切换到网课视频标签页）。';
  }
}

startBtn.onclick = async () => {
  if (!activeTabId) return;
  startBtn.disabled = true;
  startBtn.textContent = '正在启动极速扫描...';
  try {
    await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      files: ['lib/browser-exporters.js', 'lib/slide-engine.js', 'content.js'],
    });
    const opts = {
      stepSec: Number(document.getElementById('stepSelect').value),
      mode: document.getElementById('modeSelect').value,
      mergeAnimations: document.getElementById('mergeAnimChk').checked,
    };
    await chrome.scripting.executeScript({
      target: { tabId: activeTabId },
      func: (o) => { if (window.__runLecture2PptFastScan) window.__runLecture2PptFastScan(o); },
      args: [opts],
    });
    window.close();
  } catch (err) {
    videoInfo.className = 'info-pill warn';
    videoInfo.textContent = `启动失败：${err.message}`;
    startBtn.disabled = false;
    startBtn.textContent = '🚀 开始极速提取 PPT';
  }
};

probeTab();
