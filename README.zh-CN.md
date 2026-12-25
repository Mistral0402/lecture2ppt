<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>免下载提取上课视频 PPTX / PDF 并自动整理老师讲义</strong><br />
    一键在线网页版（学校内网 / 需登录网课全通用） · 本地 FFmpeg 增强模式 + 命令行
  </p>

  <p>
    <a href="https://mistral0402.github.io/lecture2ppt/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%BD%91%E9%A1%B5%E7%89%88-%E4%B8%80%E9%94%AE%E6%89%93%E5%BC%80-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="一键打开在线网页版" /></a>
    <a href="https://github.com/Mistral0402/lecture2ppt/releases/latest"><img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-%E6%9E%81%E9%80%9F%E8%B7%B3%E5%B8%A7%E6%8F%92%E4%BB%B6-10b981?style=for-the-badge&logo=googlechrome&logoColor=white" alt="下载极速跳帧插件" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
  </p>
</div>

---

## 极速提取方案（最高 100×–300× 倍速，1 小时课程几十秒扫完）

| 提取方式 | 适用平台 | 速度与工作原理 |
| :--- | :--- | :--- |
| **⚡ Chrome / Edge 极速跳帧插件** *(需登录/学校内网最快！)* | **学校内网、教务系统、雨课堂、超星、B站、MOOC** | **60×–300× 极速**（1 小时课约 20 秒！）：在已登录课程页内自动执行**粗跳 + 二分精定位**，跨域视频自动切换无跨域截图，扫完自动弹出审核与 PPTX/PDF/讲义导出台。[下载 v1.2.0 插件压缩包 →](https://github.com/Mistral0402/lecture2ppt/releases/latest)（解压后在 `chrome://extensions` 开启开发者模式 → 加载已解压的扩展程序即可） |
| **📺 在线网页版 — 标签页捕获** | **免装插件，通吃一切需登录网页** | 支持常规 1×–4× 与 **⚡ 16× 极速 180ms 高频采样** + 实时蓝框裁剪幕布 + 同步录音频。[一键打开网页版 →](https://mistral0402.github.io/lecture2ppt/) |
| **🔗 公开直链 / 📁 本地录播** | 公开 `.mp4`/`.webm` 或本地视频 + `.srt`/`.vtt` | 升级为 **100×–300× 二分跳帧扫描**（纯浏览器零上传），或双击 `start-web.bat` 调用本地 FFmpeg。 |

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
