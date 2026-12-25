<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>Extract clean PPTX / PDF slide decks &amp; time-aligned teacher handouts from any lecture video</strong><br />
    Online 1-Click Web Studio (No Download Needed!) · School Portals &amp; MOOCs · Local FFmpeg Mode + CLI
  </p>

  <p>
    <a href="https://mistral0402.github.io/lecture2ppt/"><img src="https://img.shields.io/badge/Web%20Studio-Open%20Online-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Open Online Web Studio" /></a>
    <a href="https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js"><img src="https://img.shields.io/badge/Tampermonkey-1--Click%20Install-f59e0b?style=for-the-badge&logo=tampermonkey&logoColor=white" alt="1-Click Tampermonkey Install" /></a>
    <a href="https://github.com/Mistral0402/lecture2ppt/releases/latest"><img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-Extension%20ZIP-10b981?style=for-the-badge&logo=googlechrome&logoColor=white" alt="Download Chrome/Edge Extension" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <strong>English</strong> &nbsp;|&nbsp; <a href="./README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## Ultra-Fast Extraction Across Every Platform (Up to 100×–300× Speed)

| Input Method | Install Effort | Works On | Speed &amp; Features |
| :--- | :--- | :--- | :--- |
| **🐒 Tampermonkey Userscript** *(1-Click Install!)* | **1 click** (with Tampermonkey / Violentmonkey) | School intranets, logged-in LMS, MOOCs, Bilibili | **60×–300× binary jump** directly on any video page with a floating `⚡ 提取 PPT` button + built-in PPTX/PDF/Handout modal. [1-Click Install →](https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js) |
| **🔖 Drag-to-Bookmarks Bar** *(Zero Install!)* | **Drag 1 button** to bookmarks bar | Most school portals &amp; HTML5 course pages | Zero extensions needed — open [Web Studio](https://mistral0402.github.io/lecture2ppt/) and drag the orange bookmarklet button to your bookmarks bar. |
| **🧩 Chrome / Edge Extension** | Unzip &amp; Load Unpacked (~26 KB) | **Strict CSP &amp; cross-origin CDN sites** | Auto-falls back to `captureVisibleTab` when video canvas is cross-origin tainted. [Download ZIP →](https://github.com/Mistral0402/lecture2ppt/releases/latest) |
| **🌐 Online Web Studio / Local CLI** | **Zero install** (or `start-web.bat`) | Live tab capture (up to **16×**), public URLs, local recordings + `.srt`/`.vtt` | Drag-to-crop ROI, optional AI OCR/Summary (DeepSeek/Qwen/Gemini/Groq/Ollama), PPTX/PDF/HTML/Markdown/ZIP. [Open Online →](https://mistral0402.github.io/lecture2ppt/) |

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
