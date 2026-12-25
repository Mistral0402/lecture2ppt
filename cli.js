#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { extractSlides } = require('./src/slide-detector');
const { parseSubtitles, alignTranscriptToSlides } = require('./src/subtitle-parser');
const { transcribeLectureAudio, enrichSlidesWithAi } = require('./src/ai-service');
const { buildPptxBuffer } = require('./src/pptx-builder');
const { buildPdfBuffer } = require('./src/pdf-builder');
const { buildMarkdownHandout, buildHtmlHandout } = require('./src/handout-builder');

function printHelp() {
  console.log(`
Lecture2PPT — Extract PPTX / PDF & Teacher Handouts from Class/Online Course Videos

Usage:
  node cli.js <video-file> [options]

Options:
  --mode <online|classroom>   Preset mode (default: online)
  --out <dir>                 Output folder (default: ./<video-name>_output)
  --title <text>              Course/lecture title
  --roi <x,y,w,h>             Normalized projector crop box in [0..1], e.g. 0.1,0.08,0.8,0.82
  --srt <file>                Import .srt / .vtt subtitles and time-align to slides
  --threshold <num>           Override slide change sensitivity (e.g. 0.045 online, 0.14 classroom)
  --no-merge-anim             Keep every incremental PPT animation step
  --formats <list>            Comma-separated outputs: pptx,pdf,md,html (default: pptx,pdf,md,html)

Optional AI / Speech / OCR Flags (also reads env vars):
  --stt                       Enable speech-to-text (Whisper API or local whisper)
  --stt-base-url <url>        OpenAI-compatible STT base URL (e.g. https://api.groq.com/openai/v1)
  --stt-api-key <key>         STT API key (or env STT_API_KEY / LLM_API_KEY)
  --stt-model <model>         STT model (default: whisper-1)
  --llm-base-url <url>        OpenAI-compatible LLM base URL (DeepSeek / Qwen / Gemini / Ollama)
  --llm-api-key <key>         LLM API key (or env LLM_API_KEY)
  --llm-model <model>         LLM model name (e.g. deepseek-chat / qwen-vl-max)
  --vision-ocr                Use vision LLM to OCR slide text & formulas
  --local-ocr                 Use local Tesseract OCR if installed
  -h, --help                  Show this help
`);
}

function parseArgs(argv) {
  const args = { formats: ['pptx', 'pdf', 'md', 'html'], mergeAnimations: true, mode: 'online' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h' || a === '--help') { args.help = true; continue; }
    if (a === '--no-merge-anim') { args.mergeAnimations = false; continue; }
    if (a === '--stt') { args.enableStt = true; continue; }
    if (a === '--vision-ocr') { args.enableVisionOcr = true; continue; }
    if (a === '--local-ocr') { args.enableLocalOcr = true; continue; }
    if (a.startsWith('--')) {
      const val = argv[++i];
      if (a === '--mode') args.mode = val;
      else if (a === '--out') args.out = val;
      else if (a === '--title') args.title = val;
      else if (a === '--roi') {
        const [x, y, w, h] = String(val).split(',').map(Number);
        args.roi = { x, y, w, h };
      }
      else if (a === '--srt') args.srt = val;
      else if (a === '--threshold') args.threshold = Number(val);
      else if (a === '--formats') args.formats = String(val).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
      else if (a === '--stt-base-url') args.sttBaseUrl = val;
      else if (a === '--stt-api-key') args.sttApiKey = val;
      else if (a === '--stt-model') args.sttModel = val;
      else if (a === '--llm-base-url') args.llmBaseUrl = val;
      else if (a === '--llm-api-key') args.llmApiKey = val;
      else if (a === '--llm-model') args.llmModel = val;
    } else if (!args.video) {
      args.video = a;
    }
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.video) {
    printHelp();
    process.exit(args.help ? 0 : 1);
  }

  const videoPath = path.resolve(args.video);
  if (!fs.existsSync(videoPath)) {
    console.error(`Error: video file not found: ${videoPath}`);
    process.exit(1);
  }

  const baseName = path.basename(videoPath, path.extname(videoPath));
  const title = args.title || baseName;
  const outDir = path.resolve(args.out || `${baseName}_output`);
  fs.mkdirSync(outDir, { recursive: true });

  console.log(`[1/4] Extracting slides (${args.mode} mode)...`);
  const result = await extractSlides({
    videoPath,
    outputDir: outDir,
    mode: args.mode,
    roi: args.roi || null,
    threshold: args.threshold,
    mergeAnimations: args.mergeAnimations,
    onProgress: (_stage, pct, msg) => console.log(`  [${String(pct).padStart(3, ' ')}%] ${msg}`),
  });

  const aiConfig = {
    llmBaseUrl: args.llmBaseUrl || process.env.LLM_BASE_URL || '',
    llmApiKey: args.llmApiKey || process.env.LLM_API_KEY || '',
    llmModel: args.llmModel || process.env.LLM_MODEL || '',
    sttBaseUrl: args.sttBaseUrl || process.env.STT_BASE_URL || '',
    sttApiKey: args.sttApiKey || process.env.STT_API_KEY || '',
    sttModel: args.sttModel || process.env.STT_MODEL || 'whisper-1',
    enableVisionOcr: Boolean(args.enableVisionOcr),
    enableLocalOcr: Boolean(args.enableLocalOcr),
  };

  if (args.srt) {
    console.log(`[2/4] Aligning subtitles from ${args.srt}...`);
    const segs = parseSubtitles(fs.readFileSync(path.resolve(args.srt), 'utf8'));
    alignTranscriptToSlides(result.slides, segs);
  } else if (args.enableStt && result.videoInfo.hasAudio) {
    console.log('[2/4] Transcribing lecture audio...');
    const segs = await transcribeLectureAudio(videoPath, outDir, aiConfig, (_s, m) => console.log(`  ${m}`));
    alignTranscriptToSlides(result.slides, segs);
  } else {
    console.log('[2/4] No subtitle/STT enabled (skipping speech alignment).');
  }

  let overallSummary = '';
  if (aiConfig.enableVisionOcr || aiConfig.enableLocalOcr || (aiConfig.llmBaseUrl && aiConfig.llmModel)) {
    console.log('[3/4] Running OCR / AI handout synthesis...');
    const enriched = await enrichSlidesWithAi(result.slides, aiConfig, (_s, m) => console.log(`  ${m}`));
    overallSummary = enriched.overallSummary || '';
  } else {
    console.log('[3/4] Offline mode (skipping AI enrichment).');
  }

  console.log('[4/4] Exporting outputs...');
  const jobData = { title, mode: result.mode, videoInfo: result.videoInfo, slides: result.slides, overallSummary };

  if (args.formats.includes('pptx')) {
    const p = path.join(outDir, `${baseName}.pptx`);
    fs.writeFileSync(p, buildPptxBuffer(result.slides, { title }));
    console.log(`  Saved PPTX:     ${p}`);
  }
  if (args.formats.includes('pdf')) {
    const p = path.join(outDir, `${baseName}.pdf`);
    fs.writeFileSync(p, await buildPdfBuffer(result.slides));
    console.log(`  Saved PDF:      ${p}`);
  }
  if (args.formats.includes('md') || args.formats.includes('markdown')) {
    const p = path.join(outDir, 'handout.md');
    fs.writeFileSync(p, buildMarkdownHandout(jobData), 'utf8');
    console.log(`  Saved Markdown: ${p}`);
  }
  if (args.formats.includes('html')) {
    const p = path.join(outDir, 'handout.html');
    fs.writeFileSync(p, buildHtmlHandout(jobData), 'utf8');
    console.log(`  Saved HTML:     ${p}`);
  }

  console.log(`\nDone! Extracted ${result.slides.length} slides to: ${outDir}`);
}

main().catch((err) => {
  console.error('Error:', err.message || err);
  process.exit(1);
});
