import { ItemView, MarkdownRenderer, Notice, TFile, WorkspaceLeaf } from "obsidian";
import { AiClient, buildSystemPrompt } from "./ai-client";
import { ChatMessage, PaperAnalysis, PluginSettings } from "./types";
import type ResearchPaperPlugin from "./main";

export const RESEARCH_VIEW_TYPE = "research-paper-view";

// ── Progress step state ────────────────────────────────────────────────────────

interface ProgressStep {
  iconEl: HTMLElement;
  textEl: HTMLElement;
}

export class ResearchView extends ItemView {
  private plugin: ResearchPaperPlugin;
  private settings: PluginSettings;
  private aiClient: AiClient;

  private analysis: PaperAnalysis | null = null;
  private messages: ChatMessage[] = [];
  private isStreaming = false;

  // DOM refs
  private paperInfoEl!: HTMLElement;
  private messagesEl!: HTMLElement;
  private inputEl!: HTMLTextAreaElement;
  private sendBtn!: HTMLButtonElement;

  // Progress state
  private progressBubble: HTMLElement | null = null;
  private progressSteps: Map<string, ProgressStep> = new Map();
  private rawStreamEl: HTMLElement | null = null;

  constructor(leaf: WorkspaceLeaf, plugin: ResearchPaperPlugin) {
    super(leaf);
    this.plugin = plugin;
    this.settings = plugin.settings;
    this.aiClient = plugin.aiClient;
  }

  getViewType(): string { return RESEARCH_VIEW_TYPE; }
  getDisplayText(): string {
    return this.analysis ? `💬 ${this.analysis.title.slice(0, 25)}` : "Research Chat";
  }
  getIcon(): string { return "message-square"; }

  async onOpen(): Promise<void> { this.buildUI(); }
  async onClose(): Promise<void> {}

  // ── UI ────────────────────────────────────────────────────────────────────────

  private buildUI(): void {
    const root = this.containerEl.children[1] as HTMLElement;
    root.empty();
    root.addClass("rpa-root");

    const header = root.createDiv({ cls: "rpa-header" });
    header.createSpan({ cls: "rpa-header-title", text: "Research Chat" });

    this.paperInfoEl = root.createDiv({ cls: "rpa-paper-info rpa-hidden" });

    const chips = root.createDiv({ cls: "rpa-chips" });
    const suggestions = [
      "What are the core contributions?",
      "Explain the experimental design",
      "What are the limitations?",
      "How does this compare to prior work?",
      "Summarize the methodology",
    ];
    for (const s of suggestions) {
      const chip = chips.createEl("button", { cls: "rpa-chip", text: s });
      chip.addEventListener("click", () => {
        if (!this.analysis) { new Notice("Please analyze a PDF first."); return; }
        this.inputEl.value = s;
        this.submitMessage();
      });
    }

    this.messagesEl = root.createDiv({ cls: "rpa-messages" });
    this.messagesEl.createDiv({
      cls: "rpa-placeholder",
      text: 'Right-click a PDF in the file explorer → "Research Assistant: Analyze paper"',
    });

    const inputRow = root.createDiv({ cls: "rpa-input-row" });
    this.inputEl = inputRow.createEl("textarea", {
      cls: "rpa-input",
      placeholder: "Ask anything about this paper… (Enter to send, Shift+Enter for newline)",
    });
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.submitMessage();
      }
    });

    this.sendBtn = inputRow.createEl("button", {
      cls: "rpa-send-btn",
      text: "Send",
    });
    this.sendBtn.addEventListener("click", () => this.submitMessage());
  }

  // ── Progress API (called from main.ts during analysis) ────────────────────────

  startAnalysisProgress(): void {
    this.messagesEl.empty();
    this.progressSteps.clear();
    this.rawStreamEl = null;

    this.progressBubble = this.messagesEl.createDiv({
      cls: "rpa-bubble rpa-bubble-assistant rpa-progress-bubble",
    });

    const title = this.progressBubble.createDiv({ cls: "rpa-progress-title" });
    title.createSpan({ text: "⟳ Analyzing…" });
  }

  addStep(id: string, text: string): void {
    if (!this.progressBubble) return;
    const row = this.progressBubble.createDiv({ cls: "rpa-step" });
    const iconEl = row.createSpan({ cls: "rpa-step-icon rpa-step-pending", text: "⋯" });
    const textEl = row.createSpan({ cls: "rpa-step-text", text });
    this.progressSteps.set(id, { iconEl, textEl });
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  completeStep(id: string, detail?: string): void {
    const step = this.progressSteps.get(id);
    if (!step) return;
    step.iconEl.textContent = "✅";
    step.iconEl.className = "rpa-step-icon rpa-step-done";
    if (detail) {
      step.textEl.textContent = step.textEl.textContent + `  ${detail}`;
    }
  }

  failStep(id: string, detail?: string): void {
    const step = this.progressSteps.get(id);
    if (!step) return;
    step.iconEl.textContent = "❌";
    step.iconEl.className = "rpa-step-icon rpa-step-fail";
    if (detail) step.textEl.textContent = step.textEl.textContent + `  ${detail}`;
  }

  /** Open a collapsible raw-stream panel and start piping tokens into it */
  startRawStream(label = "Raw AI output"): void {
    if (!this.progressBubble) return;
    const details = this.progressBubble.createEl("details", {
      cls: "rpa-raw-details",
    });
    details.createEl("summary", { cls: "rpa-raw-summary", text: `${label} ▸` });
    this.rawStreamEl = details.createEl("pre", { cls: "rpa-raw-text" });
  }

  appendRawToken(token: string): void {
    if (!this.rawStreamEl) return;
    this.rawStreamEl.textContent += token;
    // Only scroll if the details are open
    const details = this.rawStreamEl.closest("details");
    if (details?.open) {
      this.rawStreamEl.scrollTop = this.rawStreamEl.scrollHeight;
    }
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  finishRawStream(): void {
    if (!this.progressBubble) return;
    const title = this.progressBubble.querySelector(".rpa-progress-title");
    if (title) title.textContent = "✅ Analysis complete";
  }

  // ── Load completed analysis ───────────────────────────────────────────────────

  async loadAnalysis(analysis: PaperAnalysis): Promise<void> {
    this.analysis = analysis;
    this.messages = [];
    this.settings = this.plugin.settings;
    this.aiClient = this.plugin.aiClient;

    // Clear progress, show paper info bar
    this.progressBubble = null;
    this.rawStreamEl = null;

    this.paperInfoEl.removeClass("rpa-hidden");
    this.paperInfoEl.empty();

    const titleSpan = this.paperInfoEl.createSpan({
      cls: "rpa-paper-title",
      text: `📄 ${analysis.title.slice(0, 45)}`,
    });
    titleSpan.title = analysis.title;

    const openLink = this.paperInfoEl.createEl("button", {
      cls: "rpa-open-note-btn",
      text: "Open note ↗",
    });
    openLink.addEventListener("click", async () => {
      const noteFile = this.app.vault.getAbstractFileByPath(analysis.notePath);
      if (noteFile instanceof TFile) {
        const leaf = this.app.workspace.getLeaf("tab");
        await leaf.openFile(noteFile);
      }
    });

    // Clear progress bubble and add summary
    this.messagesEl.empty();

    this.addBubble(
      "assistant",
      `**${analysis.title}**\n\n${analysis.summary}${
        analysis.keyContributions.length > 0
          ? "\n\n**核心贡献：**\n" +
            analysis.keyContributions.map((c) => `- ${c}`).join("\n")
          : ""
      }`
    );

    this.inputEl.focus();
  }

  // ── Chat ──────────────────────────────────────────────────────────────────────

  private async submitMessage(): Promise<void> {
    const text = this.inputEl.value.trim();
    if (!text || this.isStreaming) return;
    if (!this.analysis) {
      new Notice("Please analyze a PDF first.");
      return;
    }

    this.inputEl.value = "";
    this.addBubble("user", text);
    this.messages.push({ role: "user", content: text, timestamp: Date.now() });

    const systemPrompt = buildSystemPrompt(
      this.analysis.title,
      this.analysis.fullText.slice(0, this.settings.maxContextChars),
      this.settings.responseLanguage
    );

    this.isStreaming = true;
    this.sendBtn.disabled = true;
    this.sendBtn.textContent = "…";

    const bubble = this.addBubble("assistant", "");
    const contentEl = bubble.querySelector(".rpa-bubble-content") as HTMLElement;
    let fullResponse = "";

    try {
      if (this.settings.streamResponses) {
        for await (const delta of this.aiClient.stream(systemPrompt, this.messages)) {
          fullResponse += delta;
          contentEl.textContent = fullResponse;
          this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
        }
        contentEl.empty();
        await MarkdownRenderer.render(this.app, fullResponse, contentEl, "", this);
      } else {
        fullResponse = await this.aiClient.complete(systemPrompt, this.messages);
        await MarkdownRenderer.render(this.app, fullResponse, contentEl, "", this);
      }

      this.messages.push({
        role: "assistant",
        content: fullResponse,
        timestamp: Date.now(),
      });

      await this.appendChatToNote(text, fullResponse);

      if (fullResponse.includes("【quote】") && this.settings.pdfPlusIntegration) {
        this.offerAnnotation(bubble, fullResponse);
      }
    } catch (e) {
      contentEl.textContent = `⚠️ Error: ${(e as Error).message}`;
    } finally {
      this.isStreaming = false;
      this.sendBtn.disabled = false;
      this.sendBtn.textContent = "Send";
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }
  }

  private async appendChatToNote(question: string, answer: string): Promise<void> {
    if (!this.analysis?.notePath) return;
    const noteFile = this.app.vault.getAbstractFileByPath(this.analysis.notePath);
    if (!(noteFile instanceof TFile)) return;
    const current = await this.app.vault.read(noteFile);
    const qa = `\n**Q:** ${question}\n\n**A:** ${answer}\n\n---\n`;
    await this.app.vault.modify(noteFile, current + qa);
  }

  // ── Bubbles ───────────────────────────────────────────────────────────────────

  private addBubble(role: "user" | "assistant", content: string): HTMLElement {
    const bubble = this.messagesEl.createDiv({
      cls: `rpa-bubble rpa-bubble-${role}`,
    });
    const contentEl = bubble.createDiv({ cls: "rpa-bubble-content" });

    if (content) {
      MarkdownRenderer.render(this.app, content, contentEl, "", this);
    }

    const actions = bubble.createDiv({ cls: "rpa-bubble-actions" });
    const copyBtn = actions.createEl("button", {
      cls: "rpa-copy-btn",
      text: "Copy",
    });
    copyBtn.addEventListener("click", () => {
      navigator.clipboard.writeText(content);
      copyBtn.textContent = "Copied!";
      setTimeout(() => (copyBtn.textContent = "Copy"), 1500);
    });

    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    return bubble;
  }

  // ── PDF++ integration ─────────────────────────────────────────────────────────

  private offerAnnotation(bubble: HTMLElement, response: string): void {
    const pdfPlusPlugin = (this.app as any).plugins?.getPlugin("pdf-plus");
    if (!pdfPlusPlugin) return;

    const quotes = [...response.matchAll(/【quote】([\s\S]*?)【\/quote】/g)].map(
      (m) => m[1].trim()
    );
    if (quotes.length === 0) return;

    const actionsEl = bubble.querySelector(".rpa-bubble-actions") as HTMLElement;
    const annotateBtn = actionsEl.createEl("button", {
      cls: "rpa-annotate-btn",
      text: `Highlight ${quotes.length} quote(s) in PDF`,
    });
    annotateBtn.addEventListener("click", () => {
      try {
        for (const quote of quotes) {
          if (typeof pdfPlusPlugin.highlightText === "function") {
            pdfPlusPlugin.highlightText(quote);
          } else {
            navigator.clipboard.writeText(quote);
            new Notice(`Copied to clipboard for PDF++ search:\n"${quote.slice(0, 60)}…"`);
            break;
          }
        }
        new Notice(`Highlighted ${quotes.length} passage(s) in PDF++`);
      } catch (e) {
        new Notice(`PDF++ annotation failed: ${(e as Error).message}`);
      }
    });
  }
}
