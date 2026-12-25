<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>免下载提取上课视频 PPTX / PDF 并自动整理老师讲义</strong><br />
    一键在线网页版（学校内网 / 需登录网课全通用） · 本地 FFmpeg 增强模式 + 命令行
  </p>

  <p>
    <a href="https://mistral0402.github.io/lecture2ppt/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%BD%91%E9%A1%B5%E7%89%88-%E4%B8%80%E9%94%AE%E6%89%93%E5%BC%80-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="一键打开在线网页版" /></a>
    <img src="https://img.shields.io/badge/%E9%9B%B6%E4%BE%9D%E8%B5%96-Zero%20npm-10b981?style=for-the-badge" alt="零 npm 依赖" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
  </p>
</div>

---

## 三合一输入方式（无需下载动辄几 GB 的录播视频）

| 提取方式 | 适用平台 | 工作原理 |
| :--- | :--- | :--- |
| **📺 捕获课程标签页** *(推荐)* | **学校内网、需登录教务/学习平台、B站、MOOC、腾讯会议/雨课堂** | 你在浏览器另一个标签页正常登录播放课程（支持 2 倍速）→ 点击 **选择课程标签页** → 后台自动识别换页、过滤动画与老师走动、支持拖动框选幕布，并可同步录制音频转写讲义！全程纯本地运行，零上传。 |
| **🔗 公开视频直链** | 公开的 `.mp4` / `.webm` 课程地址 | 直接粘贴直链，浏览器内快速跳帧提取，无需整段下载。 |
| **📁 本地录播 + 字幕** | 已有 `.mp4` / `.mkv` 视频与 `.srt` / `.vtt` 字幕 | 拖入在线网页即可纯浏览器离线生成 PPTX / PDF / 讲义；或运行 `start-web.bat` 调用本地 FFmpeg 高速处理。 |

---

## 快速开始

### 方式 1：免安装，一键打开在线网页版（推荐）

👉 **[https://mistral0402.github.io/lecture2ppt/](https://mistral0402.github.io/lecture2ppt/)**

1. 在另一个浏览器标签页正常登录你的学校网站或网课平台并打开课程视频；
2. 打开 Lecture2PPT 在线网页，点击 **「选择课程标签页开始捕获」**，在实时预览上按住鼠标拖动蓝框锁定 PPT / 投影幕布区域；
3. 播放完毕点 **停止并整理导出** → 勾选删减废页、在线修改笔记（可选接入 DeepSeek / 通义千问 / Groq Whisper / 硅基流动 / Gemini / 本地 Ollama 自动转写与 OCR 整理考点）→ 一键导出 **PPTX（含演讲者备注）**、**PDF**、**可打印 HTML 讲义**、**Markdown 讲义** 或 **全套学习包 ZIP**。

### 方式 2：电脑本地 FFmpeg 模式 &amp; 命令行（可选）

<details>
<summary><strong>点击展开本地服务与命令行用法</strong></summary>

需要 **Node.js 18+** 与 **FFmpeg**（Windows：`winget install Gyan.FFmpeg` | macOS：`brew install ffmpeg` | Linux：`sudo apt install ffmpeg`）：

```bash
git clone https://github.com/Mistral0402/lecture2ppt.git
cd lecture2ppt

# Windows：直接双击 start-web.bat（或运行 node web/server.js --open）
# macOS / Linux：./start-web.sh
```

命令行批量处理：
```bash
node cli.js 高数第3讲.mp4 --srt 高数第3讲.srt --out ./高数讲义
node cli.js 教室录播.mp4 --mode classroom --roi 0.15,0.10,0.70,0.75 --out ./课件
```

</details>

<details>
<summary><strong>📁 项目结构与自动化测试</strong></summary>

```text
lecture2ppt/
├── web/
│   ├── server.js                    # 零依赖 Node.js 本地 FFmpeg 后端服务
│   └── public/
│       ├── index.html               # 三合一可视化工作台（标签页捕获 + 直链 + 本地视频）
│       ├── slide-engine.js          # 纯浏览器双模式换页检测与 AI 讲义客户端
│       ├── browser-exporters.js     # 纯浏览器 PPTX / PDF / HTML / Markdown / ZIP 生成器
│       └── logo.svg
├── cli.js                           # 独立命令行工具
├── start-web.bat / start-web.sh     # 一键启动本地服务脚本
├── src/                             # Node.js FFmpeg 后端模块
├── .github/workflows/
│   ├── deploy-pages.yml             # 自动部署 web/public 到 GitHub Pages
│   └── ci.yml                       # GitHub Actions 端到端自动化测试
└── test/e2e.test.mjs                # 端到端测试套件
```

运行自动化测试：
```bash
npm test
```

</details>

## 开源协议

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
