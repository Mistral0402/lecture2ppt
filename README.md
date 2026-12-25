<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>Extract clean PPTX / PDF slide decks &amp; time-aligned teacher handouts from any lecture video</strong><br />
    Online Courses · Classroom Recordings · Visual Web Studio + CLI · Zero <code>npm install</code>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Dependencies-Zero%20npm-10b981?style=for-the-badge" alt="Zero npm dependencies" />
    <img src="https://img.shields.io/badge/Node.js-18%2B-0ea5e9?style=for-the-badge&logo=node.js&logoColor=white" alt="Node 18+" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## Why Lecture2PPT?

| Scenario | How Lecture2PPT Handles It |
| :--- | :--- |
| **📺 Online Courses (MOOC / Bilibili / Zoom / Teams / OBS)** | High-precision pixel change detection + **incremental animation merging** (collapses bullet-by-bullet builds into the complete final slide). |
| **🏫 Classroom Recordings (Camera / Phone Footage)** | **Interactive drag-to-crop ROI selector** for the projector screen + brightness-normalized diffing (ignores lighting flicker) + stability window (skips teachers walking across the screen) + crisp unsharp filter. |
| **📝 Teacher Handouts &amp; Notes** | Time-aligns `.srt` / `.vtt` subtitles or Whisper speech transcripts to every single slide, writes them directly into **PowerPoint Speaker Notes**, and builds printable **Markdown + HTML study handouts** (with optional AI OCR &amp; summary via DeepSeek, Qwen, Gemini, Groq, SiliconFlow, or local Ollama). |
| **⚡ Zero Dependency Pain** | Pure Node.js 18+ stdlib + FFmpeg. **No `pip install opencv / torch / paddleocr` headaches.** |

---

## Quick Start

### Prerequisite

- **Node.js 18+** ([nodejs.org](https://nodejs.org/))
- **FFmpeg** (`winget install Gyan.FFmpeg` / `brew install ffmpeg` / `sudo apt install ffmpeg`)

### Option 1: Visual Web Studio (Recommended)

```bash
git clone https://github.com/Mistral0402/lecture2ppt.git
cd lecture2ppt
```

- **Windows**: Double-click `start-web.bat` (or run `node web/server.js --open`)
- **macOS / Linux**: Run `./start-web.sh`

Your browser opens `http://127.0.0.1:8787`:
1. Choose **Online Course** or **Classroom Recording** mode.
2. Drop a video (or paste a local path for instant reading) and optionally load an `.srt` / `.vtt` subtitle file.
3. *(Classroom videos)* Click **Load Preview** and drag a box around the projector screen.
4. *(Optional)* Open **AI Settings** to pick a preset (DeepSeek / Qwen / Groq Whisper / SiliconFlow / Gemini / local Ollama) — or leave blank for **100% free offline extraction**.
5. Review extracted slides, uncheck unwanted frames, edit notes inline, and export **PPTX**, **PDF**, **HTML Handout**, **Markdown Handout**, or **All-in-One Study Pack ZIP**.

### Option 2: Command-Line Interface (Batch Friendly)

```bash
# Online course with subtitles (100% offline)
node cli.js lecture.mp4 --srt lecture.srt --out ./notes

# Classroom recording with projector ROI crop
node cli.js classroom.mp4 --mode classroom --roi 0.15,0.10,0.70,0.75 --out ./notes

# Full AI pipeline (Groq Whisper STT + DeepSeek structured handout)
node cli.js lecture.mp4 --stt \
  --stt-base-url https://api.groq.com/openai/v1 --stt-api-key $GROQ_KEY --stt-model whisper-large-v3-turbo \
  --llm-base-url https://api.deepseek.com/v1 --llm-api-key $DEEPSEEK_KEY --llm-model deepseek-chat
```

---

<details>
<summary><strong>📁 Project Architecture &amp; Testing</strong></summary>

```text
lecture2ppt/
├── web/
│   ├── server.js               # Zero-dep Node.js studio server (streaming upload, jobs, export)
│   └── public/index.html       # Interactive Web UI with Canvas ROI cropper & slide editor
├── cli.js                      # Full-featured CLI
├── start-web.bat / .sh         # One-click desktop launchers
├── src/
│   ├── ffmpeg.js               # Auto-detects FFmpeg, Tesseract, Whisper & system proxy
│   ├── slide-detector.js       # Dual-mode scene stability, ROI crop & animation build merger
│   ├── subtitle-parser.js      # SRT / WebVTT parser & per-slide timestamp alignment
│   ├── ai-service.js           # Optional Whisper STT, Vision/Tesseract OCR & OpenAI-compatible LLM
│   ├── pptx-builder.js         # Pure-JS OOXML PowerPoint (.pptx) generator with Speaker Notes
│   ├── pdf-builder.js          # Pure-JS PDF 1.4 slide deck generator
│   ├── handout-builder.js      # Markdown & printable self-contained HTML handout generator
│   └── zip-writer.js           # Pure-JS ZIP archive writer
└── test/e2e.test.mjs           # Automated E2E tests (online + classroom videos + Web API)
```

Run the automated end-to-end test suite:
```bash
npm test
```

</details>

## License

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
