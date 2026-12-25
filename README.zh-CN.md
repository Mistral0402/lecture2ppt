<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>免下载提取上课视频 PPTX / PDF 并自动整理老师讲义</strong><br />
    一键在线网页版（学校内网 / 需登录网课全通用） · 本地 FFmpeg 增强模式 + 命令行
  </p>

  <p>
    <a href="https://mistral0402.github.io/lecture2ppt/"><img src="https://img.shields.io/badge/%E5%9C%A8%E7%BA%BF%E7%BD%91%E9%A1%B5%E7%89%88-%E4%B8%80%E9%94%AE%E6%89%93%E5%BC%80-0ea5e9?style=for-the-badge&logo=googlechrome&logoColor=white" alt="一键打开在线网页版" /></a>
    <a href="https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js"><img src="https://img.shields.io/badge/%E6%B2%B9%E7%8C%B4%E8%84%9A%E6%9C%AC-%E4%B8%80%E9%94%AE%E5%AE%89%E8%A3%85-f59e0b?style=for-the-badge&logo=tampermonkey&logoColor=white" alt="油猴一键安装" /></a>
    <a href="https://github.com/Mistral0402/lecture2ppt/releases/latest"><img src="https://img.shields.io/badge/Chrome%20%2F%20Edge-%E6%89%A9%E5%B1%95%E5%8C%85-10b981?style=for-the-badge&logo=googlechrome&logoColor=white" alt="下载扩展包" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
  </p>
</div>

---

## 极速提取方案（支持油猴一键安装 / 书签栏免安装 / 百倍速跳帧）

| 使用方式 | 安装门槛 | 适用平台 | 速度与核心亮点 |
| :--- | :--- | :--- | :--- |
| **🐒 油猴脚本一键安装** *(最省心！)* | **点链接直接装**（需油猴/暴力猴） | 学校内网、教务/学习平台、B站、MOOC | 自动在课程页右下角显示 `⚡ 提取 PPT` 按钮，**60×–300× 极速二分跳帧** + 页内直接审核导出 PPTX/PDF/讲义。[点击一键安装 →](https://raw.githubusercontent.com/Mistral0402/lecture2ppt/main/userscript/lecture2ppt.user.js) |
| **🔖 一键拖到书签栏** *(彻底免装！)* | **把按钮拖到书签栏**（1 秒搞定） | 绝大多数学校内网与 HTML5 网课页 | 无需安装任何扩展，打开 [在线网页版](https://mistral0402.github.io/lecture2ppt/) 把顶部橙色按钮拖到书签栏即可。 |
| **🧩 Chrome / Edge 扩展包** | 解压后加载（仅 26 KB） | **严格 CSP 或跨域画布受限的网站** | 遇跨域视频自动切换 `captureVisibleTab` 无跨域截图，100% 稳定。[下载扩展包 →](https://github.com/Mistral0402/lecture2ppt/releases/latest) |
| **🌐 在线网页版 / 本地 CLI** | **免安装**（或双击 `start-web.bat`） | 标签页捕获（支持 **16× 极速**）、公开直链、本地录播 + 字幕 | 支持教室幕布框选裁剪、可选 DeepSeek/通义千问/Groq/Ollama 整理讲义。[一键打开网页版 →](https://mistral0402.github.io/lecture2ppt/) |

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
