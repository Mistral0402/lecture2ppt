<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>Extract clean PPTX / PDF slide decks &amp; time-aligned teacher handouts from any lecture video</strong><br />
    Online 1-Click Web Studio (No Download Needed!) · School Portals &amp; MOOCs · Local FFmpeg Mode + CLI
  </p>

  <p>
    <a href="https://mistral0402.github.io/lecture2ppt/"><img src="https://img.shields.io/badge/Web%20Studio-Open%20Online-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Online Web Studio" /></a>
    <a href="https://github.com/Mistral0402/lecture2ppt/releases/latest"><img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-Fast%20Jump%20Extension-10b981?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download Chrome/Edge Extension" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## Ultra-Fast Extraction Across Every Platform (Up to 100×–300× Speed)

| Input Method | Works On | Speed &amp; How It Works |
| :--- | :--- | :--- |
| **⚡ Chrome / Edge Fast-Jump Extension** *(Fastest for logged-in portals!)* | **School intranets, logged-in LMS, MOOCs, Bilibili, Zoom web** | **60×–300× speed** (60-min class in ~20s!): runs inside your logged-in course tab using **coarse-to-fine binary jump** (`video.currentTime`), auto-falls back to tab screenshot for cross-origin CDNs, and opens the built-in PPTX/PDF/Handout studio! [Download v1.2.0 Extension →](https://github.com/Mistral0402/lecture2ppt/releases/latest) |
| **📺 Online Web Studio — Live Tab Capture** | **Any logged-in site (zero extension install)** | Supports normal 1×–4× and **⚡ 16× Turbo 180ms capture** + live drag-to-crop ROI + tab audio recording. [Open Online →](https://mistral0402.github.io/lecture2ppt/) |
| **🔗 Direct Video URL / 📁 Local Video** | Public `.mp4`/`.webm` URLs or local files + `.srt`/`.vtt` | **100×–300× coarse-to-fine binary jump** directly in browser (zero upload) or local FFmpeg server (`start-web.bat`). |

---

## Quick Start

### Option 1: Open Online Web Studio Immediately (Zero Install)

👉 **[https://mistral0402.github.io/lecture2ppt/](https://mistral0402.github.io/lecture2ppt/)**

1. Open your lecture or school portal in another browser tab (logged in as usual).
2. Click **Select Course Tab** in Lecture2PPT, optionally drag a blue ROI box around the slide/projector area, and let the lecture play.
3. Click **Stop &amp; Review** → uncheck unwanted slides, edit notes (or run optional AI OCR/summary via DeepSeek / Qwen / Groq Whisper / Gemini / Ollama) → export **PPTX (with Speaker Notes)**, **PDF**, **Printable HTML Handout**, **Markdown**, or **Study Pack ZIP**.

### Option 2: Local FFmpeg Web Studio &amp; CLI (Optional)

<details>
<summary><strong>Expand Local Server &amp; CLI Commands</strong></summary>

Requires **Node.js 18+** and **FFmpeg** (`winget install Gyan.FFmpeg` / `brew install ffmpeg` / `sudo apt install ffmpeg`):

```bash
git clone https://github.com/Mistral0402/lecture2ppt.git
cd lecture2ppt

# Windows: double-click start-web.bat (or run node web/server.js --open)
# macOS / Linux: ./start-web.sh
```

CLI batch mode:
```bash
node cli.js lecture.mp4 --srt lecture.srt --out ./notes
node cli.js classroom.mp4 --mode classroom --roi 0.15,0.10,0.70,0.75 --out ./notes
```

</details>

<details>
<summary><strong>📁 Project Architecture &amp; Testing</strong></summary>

```text
lecture2ppt/
├── web/
│   ├── server.js                    # Zero-dep Node.js local FFmpeg studio server
│   └── public/
│       ├── index.html               # 3-in-1 Studio UI (Tab Capture + URL + Local File)
│       ├── slide-engine.js          # Pure-browser dual-mode slide detector & AI client
│       ├── browser-exporters.js     # Pure-browser PPTX, PDF, HTML, Markdown & ZIP builders
│       └── logo.svg
├── cli.js                           # Standalone CLI
├── start-web.bat / start-web.sh     # One-click local launchers
├── src/                             # Node.js FFmpeg backend engines
├── .github/workflows/
│   ├── deploy-pages.yml             # Auto-deploy web/public to GitHub Pages
│   └── ci.yml                       # Automated Ubuntu E2E tests
└── test/e2e.test.mjs                # Automated E2E test suite
```

Run tests locally:
```bash
npm test
```

</details>

## License

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
