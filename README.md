# Obsidian Paper Reading Assistant

An Obsidian plugin that analyzes research PDFs with AI and gives you:

- 📊 **Mind map** — auto-generated Mermaid diagram saved into a Markdown note
- 💬 **Interactive Q&A** — chat with the paper using full-text context, streamed word-by-word
- 📝 **Auto-note** — creates a `Paper Title.md` in the same folder as the PDF, containing mind map + summary + chat log
- 🖍 **PDF++ integration** — one-click button to highlight quoted passages in PDF++
- 📡 **Live progress panel** — watch each analysis step and the raw AI stream as it happens

Supports **Anthropic Claude**, **OpenAI**, any **OpenAI-compatible endpoint** (vLLM, Ollama, LM Studio), and **Anthropic-compatible proxies**.

---

## How it works

1. Right-click a PDF in your vault → **Research Assistant: Analyze paper**
2. The right-side chat panel shows live progress while the AI reads the paper
3. A `Paper Title.md` note is created (same folder as the PDF) with a Mermaid mind map, summary, and key contributions
4. Chat freely in the panel — every exchange is appended to the note automatically

### Generated note

~~~markdown
---
tags: [paper-reading]
source: "[[Reasoning/self_distillation_zero.pdf]]"
date: 2025-01-15
pages: 31
---

# Self-Distillation Zero

## Mind Map

```mermaid
mindmap
  root((Self-Distillation Zero))
    Core Problem
      Sparse supervision cost
      No external teacher needed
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

## Summary
...

## Key Contributions
- ...

## Chat Log
...
~~~

### Live progress panel

```
⟳ Analyzing…
✅ 📄 PDF extracted · 31 pages
⋯ 🤖 Calling AI · streaming         ← animates while waiting
   Raw AI response ▸                 ← expand to watch tokens arrive
✅ 🗂 Response parsed
✅ 📝 Note created · Reasoning/Self-Distillation Zero.md
```

---

## Installation

### Requirements

- Obsidian **1.4.0** or later (desktop only)
- Node.js **18+** for building from source
- An API key for Anthropic, OpenAI, or a compatible proxy

### Build from source

```bash
git clone https://github.com/ibisbill/obsidian-research-assistant.git
cd obsidian-research-assistant
npm install
npm run build        # produces main.js
```

### Copy into your vault

```bash
VAULT="/path/to/your/vault"
PLUGIN="$VAULT/.obsidian/plugins/research-paper-assistant"
mkdir -p "$PLUGIN"
cp main.js manifest.json styles.css "$PLUGIN/"
```

Then in Obsidian:

1. **Settings → Community plugins** → disable Safe mode if needed
2. Scroll to **Research Paper Assistant** in the Installed plugins list → enable it

---

## Configuration

Open **Settings → Research Paper Assistant**:

| Setting | Description |
|---------|-------------|
| **API provider** | `Anthropic` / `OpenAI` / `Custom` |
| **API key** | Your key for the chosen provider |
| **Model** | e.g. `claude-3-5-sonnet-20241022` or `gpt-4o` |
| **Custom endpoint** | Full URL for proxy/custom endpoints (see below) |
| **Response language** | `Chinese` / `English` / `Auto` |
| **Max context chars** | How much of the paper to include (default 80 000) |
| **Stream responses** | Show AI output word-by-word in real time |
| **PDF++ integration** | Enable one-click annotation in PDF++ |

Click **Test** to verify your connection before analyzing papers.

### Provider examples

**Anthropic (Claude)**
```
Provider : Anthropic
API key  : sk-ant-...
Model    : claude-3-5-sonnet-20241022
```

**OpenAI**
```
Provider : OpenAI
API key  : sk-...
Model    : gpt-4o
```

**Anthropic-compatible proxy** (any Claude gateway)
```
Provider         : Custom
API key          : <proxy key>
Model            : claude-3-5-sonnet-20241022
Custom endpoint  : https://your-proxy.com/v1/messages
```
The plugin automatically uses Anthropic wire format (x-api-key header) when the model name starts with `claude`.

**OpenAI-compatible endpoint** (Ollama, vLLM, LM Studio…)
```
Provider         : Custom
API key          : ollama   (or whatever your server expects)
Model            : llama3
Custom endpoint  : http://localhost:11434/v1/chat/completions
```

---

## Usage

### Trigger analysis

| Method | Steps |
|--------|-------|
| **Right-click** | Right-click any PDF in the file explorer → *Research Assistant: Analyze paper* |
| **Command palette** | `Cmd/Ctrl + P` → *Analyze current PDF* (PDF must be the active file) |
| **Ribbon icon** | Click the brain icon in the left sidebar |

### Chat panel

- **Quick chips** at the top let you ask common questions in one click
- Type freely in the input box; press **Enter** to send, **Shift+Enter** for a new line
- Every answer is automatically appended to the `## Chat Log` section of the note
- Use the **Copy** button on any bubble to copy the text

### PDF++ annotation

When the AI quotes a specific passage (`【quote】…【/quote】`), a **Highlight in PDF++** button appears. Clicking it calls PDF++'s highlight API to mark the passage in the open PDF viewer. Requires PDF++ ≥ 0.40.

---

## Project layout

```
src/
├── main.ts            Plugin entry — commands, ribbon, file-menu, analysis pipeline
├── settings.ts        Settings tab UI
├── types.ts           Shared TypeScript interfaces and defaults
├── pdf-processor.ts   PDF text extraction via pdfjs-dist 3.x (no separate worker needed)
├── ai-client.ts       Streaming API client — Anthropic, OpenAI, and custom endpoints
└── research-view.ts   Sidebar view — live progress traces + multi-turn chat
styles.css             UI styles (adapts to Obsidian light/dark themes)
manifest.json
```

---

## Development

```bash
npm run dev      # watch mode with inline source maps
npm run build    # minified production build → main.js
```

---

## License

MIT
