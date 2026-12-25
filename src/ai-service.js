'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { runFfmpeg, TESSERACT_BIN, WHISPER_BIN, httpRequestBuffer } = require('./ffmpeg');
const { parseSubtitles } = require('./subtitle-parser');

function buildMultipartForm(fields, fileField) {
  const boundary = '----Lecture2PPTBoundary' + crypto.randomBytes(10).toString('hex');
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined || v === null || v === '') continue;
    parts.push(
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`, 'utf8')
    );
  }
  if (fileField) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${fileField.name}"; filename="${fileField.filename}"\r\nContent-Type: ${fileField.contentType}\r\n\r\n`,
        'utf8'
      )
    );
    parts.push(fileField.buffer);
    parts.push(Buffer.from('\r\n', 'utf8'));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    body: Buffer.concat(parts),
  };
}

/**
 * Extract speech audio (16kHz mono MP3) from lecture video for transcription.
 */
async function extractAudioMp3(videoPath, outMp3Path) {
  await runFfmpeg([
    '-y', '-v', 'error',
    '-i', videoPath,
    '-vn', '-ac', '1', '-ar', '16000', '-b:a', '48k',
    outMp3Path,
  ]);
  return outMp3Path;
}

/**
 * Transcribe lecture audio via OpenAI-compatible Whisper API (OpenAI, Groq, SiliconFlow, etc.)
 * OR local `whisper` CLI if available. Returns [{ start, end, text }].
 */
async function transcribeLectureAudio(videoPath, workDir, config = {}, onProgress = () => {}) {
  const mp3Path = path.join(workDir, 'lecture_audio.mp3');
  onProgress('audio', '正在从视频提取老师讲解音频...');
  await extractAudioMp3(videoPath, mp3Path);

  // 1. Cloud / OpenAI-compatible Whisper API (Groq / OpenAI / SiliconFlow / etc.)
  const sttBase = (config.sttBaseUrl || config.llmBaseUrl || '').replace(/\/+$/, '');
  const sttKey = config.sttApiKey || config.llmApiKey || '';
  const sttModel = config.sttModel || 'whisper-1';

  if (sttBase && sttKey) {
    onProgress('stt', `正在调用语音转写接口 (${sttModel})...`);
    const audioBuf = fs.readFileSync(mp3Path);
    const { contentType, body } = buildMultipartForm(
      {
        model: sttModel,
        response_format: 'verbose_json',
        ...(config.language ? { language: config.language } : {}),
      },
      { name: 'file', filename: 'lecture.mp3', contentType: 'audio/mpeg', buffer: audioBuf }
    );
    const endpoint = sttBase.endsWith('/audio/transcriptions') ? sttBase : `${sttBase}/audio/transcriptions`;
    const res = await httpRequestBuffer(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sttKey}`,
        'Content-Type': contentType,
      },
      body,
      timeoutMs: 300000,
    });
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`Speech-to-text API failed (HTTP ${res.status}): ${res.buffer.toString('utf8').slice(0, 300)}`);
    }
    const json = JSON.parse(res.buffer.toString('utf8'));
    if (Array.isArray(json.segments) && json.segments.length > 0) {
      return json.segments.map((seg) => ({
        start: Number(seg.start) || 0,
        end: Number(seg.end) || 0,
        text: String(seg.text || '').trim(),
      })).filter((s) => s.text);
    }
    if (json.text) {
      return [{ start: 0, end: 999999, text: String(json.text).trim() }];
    }
    return [];
  }

  // 2. Local Whisper CLI fallback if installed on machine
  if (WHISPER_BIN) {
    onProgress('stt', '正在调用本机 Whisper 离线转写语音...');
    await new Promise((resolve, reject) => {
      execFile(
        WHISPER_BIN,
        [mp3Path, '--output_format', 'srt', '--output_dir', workDir, '--model', config.localWhisperModel || 'base'],
        { timeout: 600000 },
        (err) => (err ? reject(err) : resolve())
      );
    });
    const srtPath = path.join(workDir, 'lecture_audio.srt');
    if (fs.existsSync(srtPath)) {
      return parseSubtitles(fs.readFileSync(srtPath, 'utf8'));
    }
  }

  return [];
}

/**
 * Run local Tesseract OCR on a slide PNG if installed.
 */
function runLocalTesseract(pngPath, lang = 'chi_sim+eng') {
  if (!TESSERACT_BIN) return Promise.resolve('');
  return new Promise((resolve) => {
    execFile(TESSERACT_BIN, [pngPath, 'stdout', '-l', lang], { timeout: 30000 }, (err, stdout) => {
      if (err) resolve('');
      else resolve(String(stdout || '').replace(/\r\n/g, '\n').trim());
    });
  });
}

async function callChatCompletion(baseUrl, apiKey, model, messages, timeoutMs = 120000) {
  const endpoint = baseUrl.replace(/\/+$/, '').endsWith('/chat/completions')
    ? baseUrl.replace(/\/+$/, '')
    : `${baseUrl.replace(/\/+$/, '')}/chat/completions`;

  const headers = { 'Content-Type': 'application/json' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await httpRequestBuffer(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({ model, messages, temperature: 0.2 }),
    timeoutMs,
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`LLM API failed (HTTP ${res.status}): ${res.buffer.toString('utf8').slice(0, 300)}`);
  }
  const data = JSON.parse(res.buffer.toString('utf8'));
  return data.choices && data.choices[0] && data.choices[0].message
    ? String(data.choices[0].message.content || '').trim()
    : '';
}

/**
 * Optional Vision OCR + Structured Teacher Handout synthesis via any OpenAI-compatible API
 * (DeepSeek, Qwen/通义千问, Gemini, OpenAI, SiliconFlow, or local Ollama).
 */
async function enrichSlidesWithAi(slides, config = {}, onProgress = () => {}) {
  const llmBase = (config.llmBaseUrl || '').trim();
  const llmKey = (config.llmApiKey || '').trim();
  const llmModel = (config.llmModel || '').trim();
  const useVisionOcr = Boolean(config.enableVisionOcr && llmBase && llmModel);
  const useLocalOcr = Boolean(config.enableLocalOcr && TESSERACT_BIN);

  // Step A: Slide OCR (Vision LLM or local Tesseract)
  if (useVisionOcr || useLocalOcr) {
    for (let i = 0; i < slides.length; i++) {
      const s = slides[i];
      onProgress('ocr', `正在识别第 ${i + 1}/${slides.length} 页课件文字...`);
      if (useVisionOcr) {
        try {
          const b64 = fs.readFileSync(s.filePath).toString('base64');
          const txt = await callChatCompletion(llmBase, llmKey, llmModel, [
            {
              role: 'user',
              content: [
                { type: 'text', text: '请准确提取这页上课PPT/板书中的标题、正文要点和公式（公式用LaTeX表示），仅输出清晰整理的Markdown文本，不要废话。' },
                { type: 'image_url', image_url: { url: `data:image/png;base64,${b64}` } },
              ],
            },
          ]);
          if (txt) s.ocrText = txt;
        } catch {}
      } else if (useLocalOcr) {
        s.ocrText = await runLocalTesseract(s.filePath);
      }
    }
  }

  // Step B: Structured Handout Synthesis via LLM (if configured)
  let overallSummary = '';
  if (llmBase && llmModel && config.enableAiHandout !== false) {
    onProgress('llm', `正在调用 AI (${llmModel}) 整理每页讲义与课程总结...`);

    const batchSize = 5;
    for (let start = 0; start < slides.length; start += batchSize) {
      const slice = slides.slice(start, start + batchSize);
      const hasAnyText = slice.some((s) => s.ocrText || s.transcript);
      if (!hasAnyText) continue;

      const promptLines = slice.map((s) => (
        `=== SLIDE ${s.id} (${s.timeRange}) ===\n` +
        (s.ocrText ? `[课件文字]\n${s.ocrText}\n` : '') +
        (s.transcript ? `[老师口述]\n${s.transcript}\n` : '')
      )).join('\n');

      try {
        const reply = await callChatCompletion(llmBase, llmKey, llmModel, [
          {
            role: 'system',
            content: '你是专业的大学助教，擅长将课堂PPT文字和老师口述整理成结构清晰、去除口水话的精炼复习讲义。请严格返回JSON数组：[{"id":1,"title":"简短页标题","summary":"本页核心知识点与推导要点（Markdown列表）"}]，不要输出其他多余文字。',
          },
          { role: 'user', content: promptLines },
        ]);
        const jsonMatch = reply.match(/\[[\s\S]*\]/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          for (const item of parsed) {
            const target = slides.find((x) => x.id === Number(item.id));
            if (target) {
              if (item.title) target.aiTitle = String(item.title).trim();
              if (item.summary) target.aiSummary = String(item.summary).trim();
            }
          }
        }
      } catch {}
    }

    // Overall course summary
    const digest = slides
      .filter((s) => s.aiTitle || s.aiSummary || s.transcript || s.ocrText)
      .map((s) => `第${s.id}页 ${s.aiTitle || ''}: ${(s.aiSummary || s.ocrText || s.transcript).slice(0, 260)}`)
      .join('\n');

    if (digest) {
      try {
        overallSummary = await callChatCompletion(llmBase, llmKey, llmModel, [
          {
            role: 'system',
            content: '请根据以下整节课逐页内容，生成一份简洁高质量的「课程总览、核心知识框架、关键公式/概念、3道课后复习思考题」（中文 Markdown）。',
          },
          { role: 'user', content: digest.slice(0, 12000) },
        ]);
      } catch {}
    }
  }

  return { slides, overallSummary };
}

module.exports = {
  extractAudioMp3,
  transcribeLectureAudio,
  runLocalTesseract,
  enrichSlidesWithAi,
};
