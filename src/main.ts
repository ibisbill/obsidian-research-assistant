import { Notice, Plugin, TFile } from "obsidian";
import { AiClient, buildAnalysisPrompt } from "./ai-client";
import { extractPdfText } from "./pdf-processor";
import { ResearchPaperSettingTab } from "./settings";
import { DEFAULT_SETTINGS, PaperAnalysis, PluginSettings } from "./types";
import { RESEARCH_VIEW_TYPE, ResearchView } from "./research-view";

export default class ResearchPaperPlugin extends Plugin {
  settings!: PluginSettings;
  aiClient!: AiClient;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.aiClient = new AiClient(this.settings);

    this.registerView(
      RESEARCH_VIEW_TYPE,
      (leaf) => new ResearchView(leaf, this)
    );

    // ── Commands ────────────────────────────────────────────────────────────────

    this.addCommand({
      id: "analyze-current-pdf",
      name: "Analyze current PDF",
      checkCallback: (checking) => {
        const file = this.app.workspace.getActiveFile();
        if (file?.extension !== "pdf") return false;
        if (!checking) this.analyzePdf(file);
        return true;
      },
    });

    this.addCommand({
      id: "open-research-view",
      name: "Open Research Assistant panel",
      callback: () => this.activateView(),
    });

    // ── Ribbon ──────────────────────────────────────────────────────────────────

    this.addRibbonIcon("brain-circuit", "Research Assistant", async () => {
      const file = this.app.workspace.getActiveFile();
      if (file?.extension === "pdf") {
        await this.analyzePdf(file);
      } else {
        await this.activateView();
      }
    });

    // ── File-menu ───────────────────────────────────────────────────────────────

    this.registerEvent(
      this.app.workspace.on("file-menu", (menu, file) => {
        if (!(file instanceof TFile) || file.extension !== "pdf") return;
        menu.addItem((item) =>
          item
            .setTitle("Research Assistant: Analyze paper")
            .setIcon("brain-circuit")
            .onClick(() => this.analyzePdf(file))
        );
      })
    );

    this.addSettingTab(new ResearchPaperSettingTab(this.app, this));
  }

  async onunload(): Promise<void> {
    this.app.workspace.detachLeavesOfType(RESEARCH_VIEW_TYPE);
  }

  // ── Analysis pipeline ─────────────────────────────────────────────────────────

  async analyzePdf(file: TFile): Promise<void> {
    if (!this.settings.apiKey) {
      new Notice("⚠️ No API key set. Go to Settings → Research Paper Assistant.");
      return;
    }

    await this.activateView();
    const view = this.getResearchView();
    if (!view) return;

    // ── Step display ─────────────────────────────────────────────────────────
    view.startAnalysisProgress();
    view.addStep("pdf", `📄 提取 PDF 文本 · ${file.basename}`);

    // ── 1. Extract PDF ───────────────────────────────────────────────────────
    let extraction;
    try {
      extraction = await extractPdfText(
        this.app.vault,
        file,
        this.manifest.dir ?? ".obsidian/plugins/research-paper-assistant"
      );
      view.completeStep("pdf", `· ${extraction.totalPages} 页`);
    } catch (e) {
      view.failStep("pdf", (e as Error).message);
      new Notice(`❌ Failed to read PDF: ${(e as Error).message}`);
      return;
    }

    // ── 2. Stream AI analysis ────────────────────────────────────────────────
    view.addStep("ai", "🤖 AI 分析中 · 流式输出");
    view.startRawStream("AI 原始响应");

    let rawResponse = "";
    try {
      const truncated = extraction.text.slice(0, this.settings.maxContextChars);
      const prompt = buildAnalysisPrompt(truncated, this.settings.responseLanguage);

      for await (const token of this.aiClient.stream("", [
        { role: "user", content: prompt, timestamp: Date.now() },
      ])) {
        rawResponse += token;
        view.appendRawToken(token);
      }
      view.completeStep("ai", `· ${rawResponse.length} 字符`);
    } catch (e) {
      view.failStep("ai", (e as Error).message);
      new Notice(`❌ AI analysis failed: ${(e as Error).message}`);
      return;
    }

    // ── 3. Parse response ────────────────────────────────────────────────────
    view.addStep("parse", "🗂 解析分析结果");
    const analysis = this.parseAnalysisResponse(rawResponse, extraction, file);
    view.completeStep("parse");

    // ── 4. Create note ───────────────────────────────────────────────────────
    view.addStep("note", "📝 创建笔记");
    let notePath: string;
    try {
      notePath = await this.createAnalysisNote(file, analysis);
      analysis.notePath = notePath;
      view.completeStep("note", `· ${notePath}`);
    } catch (e) {
      view.failStep("note", (e as Error).message);
      new Notice(`❌ Failed to create note: ${(e as Error).message}`);
      return;
    }

    view.finishRawStream();

    // Open the note in the main editor
    const noteFile = this.app.vault.getAbstractFileByPath(notePath);
    if (noteFile instanceof TFile) {
      const leaf = this.app.workspace.getLeaf("tab");
      await leaf.openFile(noteFile);
    }

    // Load analysis into chat panel
    if (view) await view.loadAnalysis(analysis);

    new Notice(`✅ Analysis saved: "${notePath}"`);
  }

  // ── Create the .md note ───────────────────────────────────────────────────────

  private async createAnalysisNote(
    pdfFile: TFile,
    analysis: PaperAnalysis
  ): Promise<string> {
    const safeName = analysis.title
      .replace(/[\\/:*?"<>|]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 80);

    const dir = pdfFile.parent?.path ?? "";
    const notePath = dir ? `${dir}/${safeName}.md` : `${safeName}.md`;

    const today = new Date().toISOString().split("T")[0];

    const contributions =
      analysis.keyContributions.length > 0
        ? analysis.keyContributions.map((c) => `- ${c}`).join("\n")
        : "- (see mind map)";

    const content = [
      `---`,
      `tags: [paper-reading]`,
      `source: "[[${pdfFile.path}]]"`,
      `date: ${today}`,
      `pages: ${analysis.totalPages}`,
      `---`,
      ``,
      `# ${analysis.title}`,
      ``,
      `## 思维导图`,
      ``,
      "```mermaid",
      analysis.mindMapMermaid,
      "```",
      ``,
      `## 摘要`,
      ``,
      analysis.summary,
      ``,
      `## 核心贡献`,
      ``,
      contributions,
      ``,
      `---`,
      ``,
      `## 对话记录`,
      ``,
      `> 在右侧面板与论文对话，对话记录将追加到此处。`,
      ``,
    ].join("\n");

    // If the note already exists, overwrite with fresh analysis
    const existing = this.app.vault.getAbstractFileByPath(notePath);
    if (existing instanceof TFile) {
      await this.app.vault.modify(existing, content);
    } else {
      await this.app.vault.create(notePath, content);
    }

    return notePath;
  }

  // ── Parse AI response ─────────────────────────────────────────────────────────

  private parseAnalysisResponse(
    raw: string,
    extraction: { text: string; totalPages: number; title: string },
    pdfFile: TFile
  ): PaperAnalysis {
    const mindmapMatch = raw.match(/<mindmap>([\s\S]*?)<\/mindmap>/);
    const summaryMatch = raw.match(/<summary>([\s\S]*?)<\/summary>/);
    const contribMatch = raw.match(/<contributions>([\s\S]*?)<\/contributions>/);

    let mindMapMermaid = mindmapMatch?.[1]?.trim() ?? "";

    // Fallback: if parsing failed, build a minimal mermaid diagram
    if (!mindMapMermaid) {
      mindMapMermaid = `mindmap\n  root((${extraction.title.slice(0, 30)}))\n    Analysis unavailable`;
    }

    // Make sure the diagram starts with "mindmap"
    if (!mindMapMermaid.startsWith("mindmap")) {
      mindMapMermaid = "mindmap\n" + mindMapMermaid;
    }

    const summary =
      summaryMatch?.[1]?.trim() ?? "Summary not available.";

    const contributions =
      contribMatch?.[1]
        ?.trim()
        .split("\n")
        .map((l) => l.replace(/^[-*]\s*/, "").trim())
        .filter(Boolean) ?? [];

    // Try to get a better title from the root node of the mindmap
    const rootLabel = mindMapMermaid.match(/root\(\((.+?)\)\)/)?.[1];
    const title = rootLabel ?? extraction.title;

    return {
      title,
      summary,
      mindMapMermaid,
      keyContributions: contributions,
      fullText: extraction.text,
      pdfPath: pdfFile.path,
      notePath: "",   // filled in after note creation
      totalPages: extraction.totalPages,
    };
  }

  // ── View helpers ──────────────────────────────────────────────────────────────

  async activateView(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(RESEARCH_VIEW_TYPE);
    if (existing.length > 0) {
      this.app.workspace.revealLeaf(existing[0]);
      return;
    }
    const leaf = this.app.workspace.getRightLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: RESEARCH_VIEW_TYPE, active: true });
    this.app.workspace.revealLeaf(leaf);
  }

  getResearchView(): ResearchView | null {
    const leaves = this.app.workspace.getLeavesOfType(RESEARCH_VIEW_TYPE);
    if (leaves.length === 0) return null;
    return leaves[0].view as ResearchView;
  }

  // ── Settings ──────────────────────────────────────────────────────────────────

  async loadSettings(): Promise<void> {
    this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.aiClient = new AiClient(this.settings);
  }
}
