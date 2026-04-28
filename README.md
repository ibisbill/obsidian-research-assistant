# Research Paper Assistant

An Obsidian plugin that lets you drop in a research PDF and instantly get:

- 📊 **Mind map** — auto-generated Mermaid diagram saved directly into a Markdown note
- 💬 **Interactive Q&A** — chat with the paper using full-text context, streamed in real time
- 📝 **Auto-note** — creates a `Paper Title.md` in the same folder as the PDF, with mind map + summary + chat log
- 🖍 **PDF++ integration** — when the AI quotes a passage, a one-click button highlights it in PDF++

Supports **Anthropic Claude**, **OpenAI**, any **OpenAI-compatible endpoint** (vLLM, Ollama, LM Studio), and **Anthropic-compatible proxies**.

---

## Screenshot

```
┌────────────────────────────────────────┐
│  Research Chat                          │
│  📄 Self-Distillation Zero · 31 pages  │  [Open note ↗]
│  [核心贡献?] [实验设计] [局限性?] ...  │  ← quick chips
├────────────────────────────────────────┤
│  ✅ 📄 提取 PDF 文本 · 31 页            │
│  ✅ 🤖 AI 分析中 · 流式输出 · 4821 字符│
│     AI 原始响应 ▸  (expandable)         │
│  ✅ 🗂 解析分析结果                      │
│  ✅ 📝 创建笔记                          │
├────────────────────────────────────────┤
│  [input box]                    [发送]  │
└────────────────────────────────────────┘
```

The generated note looks like:

~~~markdown
---
tags: [paper-reading]
source: "[[Reasoning/self_distillation_zero.pdf]]"
date: 2025-01-15
pages: 31
---

# Self-Distillation Zero

## 思维导图

```mermaid
mindmap
  root((Self-Distillation Zero))
    Core Problem
      Sparse supervision cost
      No external teacher
    Methodology
      Phase 1 SRT training
      Phase 2 self-distillation
    Experiments
      Math reasoning benchmarks
      Outperforms RLVR baselines
    Conclusions
      Self-revision internalised
      Limitations in coverage
```

## 摘要
...

## 核心贡献
- ...

## 对话记录
...
~~~

---

## Installation

### Requirements

- Obsidian **1.4.0** or later (desktop only)
- Node.js **18+** (for building from source)
- An API key for Anthropic, OpenAI, or a compatible proxy

### Build from source

```bash
# 1. Clone the repo
git clone https://github.com/ibisbill/obsidian-research-assistant.git
cd obsidian-research-assistant

# 2. Install dependencies
npm install

# 3. Build
npm run build        # produces main.js
```

### Install into Obsidian

```bash
# Copy these three files into your vault's plugin folder:
VAULT="/path/to/your/vault"
PLUGIN="$VAULT/.obsidian/plugins/research-paper-assistant"
mkdir -p "$PLUGIN"
cp main.js manifest.json styles.css "$PLUGIN/"
```

Then in Obsidian:

1. **Settings → Community plugins** → turn off Safe mode (if needed)
2. Find **Research Paper Assistant** in the Installed plugins list → enable it

---

## Configuration

Open **Settings → Research Paper Assistant** and fill in:

| Setting | Description |
|---------|-------------|
| **API provider** | `Anthropic` / `OpenAI` / `Custom` |
| **API key** | Your key for the chosen provider |
| **Model** | e.g. `claude-3-5-sonnet-20241022` or `gpt-4o` |
| **Custom endpoint** | Full URL for custom/proxy endpoints (see below) |
| **Response language** | `中文` / `English` / `Auto` |
| **Max context chars** | How much of the paper to send (default 80 000) |
| **Stream responses** | Show AI output word-by-word |
| **PDF++ integration** | Enable one-click annotation in PDF++ |

Click **Test** to verify your connection before analysing papers.

### Provider-specific setup

**Anthropic (Claude)**
```
Provider:  Anthropic
API key:   sk-ant-...
Model:     claude-3-5-sonnet-20241022
```

**OpenAI**
```
Provider:  OpenAI
API key:   sk-...
Model:     gpt-4o
```

**Anthropic-compatible proxy** (e.g. a self-hosted or third-party Claude gateway)
```
Provider:         Custom
API key:          <proxy key>
Model:            claude-3-5-sonnet-20241022
Custom endpoint:  https://your-proxy.com/v1/messages
```
The plugin auto-detects Anthropic wire format when the model name starts with `claude`.

**OpenAI-compatible endpoint** (Ollama, vLLM, LM Studio, etc.)
```
Provider:         Custom
API key:          <key or "ollama">
Model:            llama3 (or whatever model you pulled)
Custom endpoint:  http://localhost:11434/v1/chat/completions
```

---

## Usage

### Analyzing a paper

Three ways to trigger analysis:

| Method | How |
|--------|-----|
| **Right-click** | Right-click any PDF in the file explorer → *Research Assistant: Analyze paper* |
| **Command palette** | `Cmd/Ctrl + P` → *Analyze current PDF* (when a PDF is the active file) |
| **Ribbon icon** | Click the 🧠 icon in the left sidebar |

During analysis the right-side **Research Chat** panel shows live progress:

```
✅ 📄 PDF extracted · 31 pages
⋯ 🤖 Calling AI…          ← animated while waiting
   AI raw response ▸        ← expand to watch tokens stream in
✅ 🗂 Response parsed
✅ 📝 Note created
```

### After analysis

- The generated `Paper Title.md` opens in the main editor — the Mermaid mind map renders natively.
- The **Research Chat** panel is ready for questions.
- Every Q&A exchange is automatically appended to the `## 对话记录` section of the note.

### PDF++ annotation

When the AI quotes a specific passage with `【quote】…【/quote】` markers, a **"Highlight in PDF++"** button appears. Clicking it triggers PDF++'s highlight API (requires PDF++ ≥ 0.40).

---

## Development

```bash
npm run dev      # watch mode with inline source maps
npm run build    # production build
```

**Project layout:**

```
src/
├── main.ts            Plugin entry, commands, ribbon, file-menu
├── settings.ts        Settings tab UI
├── types.ts           Shared TypeScript interfaces
├── pdf-processor.ts   PDF text extraction (pdfjs-dist 3.x)
├── ai-client.ts       Streaming API client (Anthropic / OpenAI / custom)
└── research-view.ts   Sidebar view — live progress + chat
styles.css
manifest.json
```

---

## License

MIT
