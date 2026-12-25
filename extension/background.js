'use strict';

// Keeps the latest captured slide session in memory (keyed by sessionId) for studio.html
const sessions = new Map();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === 'CAPTURE_VISIBLE_TAB') {
    const winId = sender.tab ? sender.tab.windowId : undefined;
    chrome.tabs.captureVisibleTab(winId, { format: 'jpeg', quality: 92 }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({ ok: false, error: chrome.runtime.lastError ? chrome.runtime.lastError.message : 'capture failed' });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  if (msg.type === 'STORE_SESSION_AND_OPEN') {
    const id = String(Date.now()) + '_' + Math.random().toString(36).slice(2, 7);
    sessions.set(id, {
      title: msg.title || '课程PPT',
      mode: msg.mode || 'online',
      duration: msg.duration || 0,
      captureMethod: msg.captureMethod || 'canvas',
      elapsedSec: msg.elapsedSec || 0,
      slides: msg.slides || [],
    });
    // Keep only the 3 most recent sessions in memory
    while (sessions.size > 3) {
      const oldestKey = sessions.keys().next().value;
      sessions.delete(oldestKey);
    }
    const studioUrl = chrome.runtime.getURL(`studio.html?session=${encodeURIComponent(id)}`);
    chrome.tabs.create({ url: studioUrl });
    sendResponse({ ok: true, id });
    return true;
  }

  if (msg.type === 'GET_SESSION') {
    const data = sessions.get(msg.sessionId) || null;
    sendResponse({ ok: Boolean(data), data });
    return true;
  }
});
