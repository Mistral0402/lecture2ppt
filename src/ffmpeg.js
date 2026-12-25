'use strict';

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const https = require('node:https');
const { spawn, execFileSync } = require('node:child_process');

function findBinary(baseName, envVar) {
  if (envVar && process.env[envVar] && fs.existsSync(process.env[envVar])) {
    return process.env[envVar];
  }
  const binName = process.platform === 'win32' ? `${baseName}.exe` : baseName;
  const pathDirs = (process.env.PATH || '').split(path.delimiter);
  for (const dir of pathDirs) {
    if (!dir) continue;
    const candidate = path.join(dir, binName);
    if (fs.existsSync(candidate)) return candidate;
  }
  if (process.platform === 'win32') {
    const candidates = [
      `C:\\ffmpeg\\bin\\${binName}`,
      `C:\\Program Files\\ffmpeg\\bin\\${binName}`,
      `C:\\Program Files\\Tesseract-OCR\\${binName}`,
      path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', binName),
      path.join(os.homedir(), 'scoop', 'shims', binName),
      `C:\\ProgramData\\chocolatey\\bin\\${binName}`,
    ];
    for (const c of candidates) {
      if (c && fs.existsSync(c)) return c;
    }
    if (baseName === 'ffmpeg' || baseName === 'ffprobe') {
      for (const root of ['C:\\Program Files', 'C:\\Program Files (x86)']) {
        if (!fs.existsSync(root)) continue;
        try {
          for (const d1 of fs.readdirSync(root, { withFileTypes: true })) {
            if (!d1.isDirectory()) continue;
            const p1 = path.join(root, d1.name);
            const f1 = path.join(p1, binName);
            if (fs.existsSync(f1)) return f1;
            try {
              for (const d2 of fs.readdirSync(p1, { withFileTypes: true })) {
                if (!d2.isDirectory()) continue;
                const f2 = path.join(p1, d2.name, binName);
                if (fs.existsSync(f2)) return f2;
              }
            } catch {}
          }
        } catch {}
      }
    }
  }
  return null;
}

const FFMPEG_BIN = findBinary('ffmpeg', 'FFMPEG_PATH');
const TESSERACT_BIN = findBinary('tesseract', 'TESSERACT_PATH');
const WHISPER_BIN = findBinary('whisper-cli', 'WHISPER_PATH') || findBinary('whisper', 'WHISPER_PATH');

function requireFfmpeg() {
  if (!FFMPEG_BIN) {
    throw new Error('FFmpeg not found. Install FFmpeg (Windows: winget install Gyan.FFmpeg | macOS: brew install ffmpeg | Linux: apt install ffmpeg) or set FFMPEG_PATH.');
  }
  return FFMPEG_BIN;
}

function runFfmpeg(args, onStderr) {
  const bin = requireFfmpeg();
  return new Promise((resolve, reject) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const stdoutChunks = [];
    let stderr = '';
    child.stdout.on('data', (d) => stdoutChunks.push(d));
    child.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      if (onStderr) onStderr(s);
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout: Buffer.concat(stdoutChunks), stderr });
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-600).trim()}`));
    });
  });
}

function probeVideo(videoPath) {
  const bin = requireFfmpeg();
  let raw = '';
  try {
    execFileSync(bin, ['-i', videoPath], { stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (err) {
    raw = String(err.stderr || '') + String(err.stdout || '');
  }
  let duration = 0;
  const dm = raw.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (dm) duration = Number(dm[1]) * 3600 + Number(dm[2]) * 60 + Number(dm[3]);

  let width = 0;
  let height = 0;
  const rm = raw.match(/Video:[^\r\n]*?,\s*(\d{2,5})x(\d{2,5})(?:[\s,[])/);
  if (rm) {
    width = Number(rm[1]);
    height = Number(rm[2]);
  }

  let fps = 25;
  const fm = raw.match(/(\d+(?:\.\d+)?)\s*fps/);
  if (fm) fps = Number(fm[1]);

  const hasAudio = /Stream #\d+:\d+[^:]*:\s*Audio:/i.test(raw);
  const sizeBytes = fs.existsSync(videoPath) ? fs.statSync(videoPath).size : 0;

  return {
    duration: Math.round(duration * 100) / 100,
    width,
    height,
    fps,
    hasAudio,
    sizeBytes,
  };
}

function formatTimestamp(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function detectSystemProxy() {
  const envProxy = process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy;
  if (envProxy) {
    try {
      const u = new URL(envProxy.includes('://') ? envProxy : `http://${envProxy}`);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        return { host: u.hostname, port: Number(u.port) || 8080 };
      }
    } catch {}
  }
  if (process.platform === 'win32') {
    try {
      const out = execFileSync(
        'reg',
        ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings'],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
      );
      const enabled = /ProxyEnable\s+REG_DWORD\s+0x1/i.test(out);
      const match = out.match(/ProxyServer\s+REG_SZ\s+([^\r\n]+)/i);
      if (enabled && match && match[1]) {
        let raw = match[1].trim();
        if (raw.includes('=')) {
          const mHttps = raw.match(/https=([^;]+)/i) || raw.match(/http=([^;]+)/i);
          raw = mHttps ? mHttps[1] : raw.split(';')[0];
        }
        if (!raw.startsWith('socks')) {
          const u = new URL(raw.includes('://') ? raw : `http://${raw}`);
          return { host: u.hostname, port: Number(u.port) || 8080 };
        }
      }
    } catch {}
  }
  return null;
}

const SYSTEM_PROXY = detectSystemProxy();

function httpRequestBuffer(targetUrl, { method = 'POST', headers = {}, body = null, timeoutMs = 120000 } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(targetUrl);
    const isLocal = ['127.0.0.1', 'localhost', '::1'].includes(u.hostname);
    const bodyBuf = body === null ? null : (Buffer.isBuffer(body) ? body : Buffer.from(body));
    const reqHeaders = { ...headers, Host: u.host };
    if (bodyBuf) reqHeaders['Content-Length'] = bodyBuf.length;

    const handleRes = (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode || 500, headers: res.headers, buffer: Buffer.concat(chunks) }));
      res.on('error', reject);
    };

    if (SYSTEM_PROXY && !isLocal && u.protocol === 'https:') {
      const connectReq = http.request({
        host: SYSTEM_PROXY.host,
        port: SYSTEM_PROXY.port,
        method: 'CONNECT',
        path: `${u.hostname}:${u.port || 443}`,
        timeout: timeoutMs,
      });
      connectReq.on('connect', (connectRes, socket) => {
        if (connectRes.statusCode !== 200) {
          socket.destroy();
          return reject(new Error(`Proxy CONNECT failed: HTTP ${connectRes.statusCode}`));
        }
        const tlsReq = https.request({
          hostname: u.hostname,
          port: u.port || 443,
          path: u.pathname + u.search,
          method,
          headers: reqHeaders,
          socket,
          agent: false,
          servername: u.hostname,
          timeout: timeoutMs,
        }, handleRes);
        tlsReq.on('timeout', () => tlsReq.destroy(new Error('HTTP request timed out')));
        tlsReq.on('error', reject);
        if (bodyBuf) tlsReq.write(bodyBuf);
        tlsReq.end();
      });
      connectReq.on('timeout', () => connectReq.destroy(new Error('Proxy CONNECT timed out')));
      connectReq.on('error', reject);
      connectReq.end();
      return;
    }

    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request(targetUrl, { method, headers: reqHeaders, timeout: timeoutMs }, handleRes);
    req.on('timeout', () => req.destroy(new Error('HTTP request timed out')));
    req.on('error', reject);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

module.exports = {
  FFMPEG_BIN,
  TESSERACT_BIN,
  WHISPER_BIN,
  SYSTEM_PROXY,
  requireFfmpeg,
  runFfmpeg,
  probeVideo,
  formatTimestamp,
  httpRequestBuffer,
};
