<div align="center">
  <img src="assets/logo.svg" alt="Lecture2PPT Logo" width="88" height="88" />
  <h1>Lecture2PPT</h1>
  <p>
    <strong>上课视频一键截取合成 PPTX / PDF 并提取对齐老师讲义</strong><br />
    支持网课录屏 &amp; 教室实拍录播 · 可视化网页工作台 + 命令行 · 零 <code>npm install</code> 依赖
  </p>

  <p>
    <img src="https://img.shields.io/badge/%E9%9B%B6%E4%BE%9D%E8%B5%96-Zero%20npm-10b981?style=for-the-badge" alt="零 npm 依赖" />
    <img src="https://img.shields.io/badge/Node.js-18%2B-0ea5e9?style=for-the-badge&logo=node.js&logoColor=white" alt="Node 18+" />
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-6366f1?style=for-the-badge" alt="MIT License" /></a>
  </p>

  <p>
    <a href="./README.md">English</a> &nbsp;|&nbsp; <strong>简体中文</strong>
  </p>
</div>

---

## 核心特性（网课与教室录播全通用）

| 常见场景 | Lecture2PPT 的针对性优化 |
| :--- | :--- |
| **📺 网课 / 屏幕录屏**（B站、MOOC、腾讯会议、钉钉、雨课堂、Zoom、OBS） | 高精度像素换页识别 + **PPT 动画渐显自动合并**（逐条弹出的要点自动合并为最终完整一页，拒绝几百张重复截图）。 |
| **🏫 教室实拍录播**（手机/摄像机拍摄投影幕布与黑板） | **可视化鼠标框选幕布（ROI 裁剪）** + 抗光线闪烁亮度归一化 + 稳定帧过滤（自动避开老师走动遮挡）+ 投影画面轻度锐化。 |
| **📝 老师讲义自动提取** | 支持导入 `.srt` / `.vtt` 字幕或 Whisper 语音转写，按时间轴精确对齐到每一页 PPT，自动写入 **PowerPoint 演讲者备注**，并导出 **Markdown + 可打印 HTML 图文讲义**（可选接入 DeepSeek、通义千问、硅基流动、Groq Whisper、Gemini 或本地 Ollama 自动 OCR 板书与总结考点）。 |
| **⚡ 开箱即用无环境坑** | 仅需 Node.js 18+ 与 FFmpeg，**无需折腾 Python / OpenCV / PyTorch / PaddleOCR 环境冲突**。 |

---

## 快速开始

### 环境准备

- **Node.js 18+**（[nodejs.org](https://nodejs.org/)）
- **FFmpeg**（Windows：`winget install Gyan.FFmpeg` | macOS：`brew install ffmpeg` | Linux：`sudo apt install ffmpeg`）

### 方式 1：可视化网页工作台（推荐）

```bash
git clone https://github.com/Mistral0402/lecture2ppt.git
cd lecture2ppt
```

- **Windows**：直接双击 `start-web.bat`（或运行 `node web/server.js --open`）
- **macOS / Linux**：运行 `./start-web.sh`

启动后自动打开 `http://127.0.0.1:8787`：
1. 选择 **📺 网课录屏模式** 或 **🏫 教室实拍录播模式**；
2. 拖入视频文件（或直接粘贴本机路径秒读免复制），如有录播字幕可一并选择 `.srt` / `.vtt`；
3. *（教室录播推荐）* 点击 **加载预览 / 框选幕布**，在画面上直接拖动蓝框锁定投影屏幕；
4. *（可选）* 展开 AI 配置栏填入 DeepSeek / 通义千问 / Groq Whisper / 硅基流动 / Gemini / 本地 Ollama 接口；不填也可 **100% 免费离线**完成截 PPT 与字幕讲义对齐；
5. 提取完成后可在页面中预览、取消勾选不需要的废页、在线修改讲义备注，一键导出 **PPTX（含演讲者备注）**、**PDF**、**HTML 讲义**、**Markdown 讲义** 或 **全套学习包 ZIP**。

### 方式 2：命令行批量处理

```bash
# 网课视频 + 字幕（100% 离线）
node cli.js 高数第3讲.mp4 --srt 高数第3讲.srt --out ./高数讲义

# 教室实拍录播 + 框选幕布区域
node cli.js 教室录播.mp4 --mode classroom --roi 0.15,0.10,0.70,0.75 --out ./课件

# 全自动 AI 流水线（Groq 免费高速 Whisper 语音转写 + DeepSeek 整理结构化讲义）
node cli.js 录播.mp4 --stt \
  --stt-base-url https://api.groq.com/openai/v1 --stt-api-key $GROQ_KEY --stt-model whisper-large-v3-turbo \
  --llm-base-url https://api.deepseek.com/v1 --llm-api-key $DEEPSEEK_KEY --llm-model deepseek-chat
```

---

<details>
<summary><strong>📁 项目结构与自动化测试</strong></summary>

```text
lecture2ppt/
├── web/
│   ├── server.js               # 零依赖 Node.js 后端（流式大视频上传、异步任务、多格式导出）
│   └── public/index.html       # 可视化工作台（ROI 幕布框选、AI 快捷模板、页面审核编辑）
├── cli.js                      # 完整命令行工具
├── start-web.bat / .sh         # Windows / macOS / Linux 一键启动脚本
├── src/
│   ├── ffmpeg.js               # 自动探测 FFmpeg / Tesseract / Whisper 与系统代理
│   ├── slide-detector.js       # 双模式稳定换页检测、ROI 裁剪与动画渐显合并引擎
│   ├── subtitle-parser.js      # SRT / WebVTT 字幕解析与按页时间轴对齐
│   ├── ai-service.js           # 可选语音转写、OCR 与 OpenAI 兼容大模型讲义整理
│   ├── pptx-builder.js         # 纯 JS 生成标准 OOXML PowerPoint（含演讲者备注）
│   ├── pdf-builder.js          # 纯 JS 生成标准 PDF 1.4 课件
│   ├── handout-builder.js      # 生成 Markdown 与可打印单文件 HTML 图文讲义
│   └── zip-writer.js           # 纯 JS ZIP 打包器
└── test/e2e.test.mjs           # 端到端自动化测试（合成网课+教室视频+网页API全流程）
```

运行自动化测试：
```bash
npm test
```

</details>

## 开源协议

[MIT](./LICENSE) © [Mistral0402](https://github.com/Mistral0402)
