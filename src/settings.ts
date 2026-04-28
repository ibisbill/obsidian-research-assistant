import { App, PluginSettingTab, Setting, Notice } from "obsidian";
import {
  ANTHROPIC_MODELS,
  DEFAULT_SETTINGS,
  OPENAI_MODELS,
  PluginSettings,
} from "./types";
import type ResearchPaperPlugin from "./main";

export class ResearchPaperSettingTab extends PluginSettingTab {
  plugin: ResearchPaperPlugin;

  constructor(app: App, plugin: ResearchPaperPlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display(): void {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "Research Paper Assistant" });

    // ── API Provider ──────────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("API provider")
      .setDesc("Choose which AI provider to use")
      .addDropdown((dd) =>
        dd
          .addOption("anthropic", "Anthropic (Claude)")
          .addOption("openai", "OpenAI")
          .addOption("custom", "Custom endpoint")
          .setValue(this.plugin.settings.apiProvider)
          .onChange(async (value: PluginSettings["apiProvider"]) => {
            this.plugin.settings.apiProvider = value;
            // Auto-fill default model for the selected provider
            if (value === "anthropic") {
              this.plugin.settings.model = DEFAULT_SETTINGS.model;
            } else if (value === "openai") {
              this.plugin.settings.model = "gpt-4o";
            }
            await this.plugin.saveSettings();
            this.display(); // re-render to show provider-specific options
          })
      );

    // ── API Key ───────────────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("API key")
      .setDesc(
        this.plugin.settings.apiProvider === "anthropic"
          ? "Your Anthropic API key (starts with sk-ant-)"
          : this.plugin.settings.apiProvider === "openai"
          ? "Your OpenAI API key (starts with sk-)"
          : "API key for your custom endpoint"
      )
      .addText((text) =>
        text
          .setPlaceholder("Enter your API key")
          .setValue(this.plugin.settings.apiKey)
          .onChange(async (value) => {
            this.plugin.settings.apiKey = value.trim();
            await this.plugin.saveSettings();
          })
          .inputEl.setAttribute("type", "password")
      );

    // ── Model ─────────────────────────────────────────────────────────────────
    const modelSetting = new Setting(containerEl)
      .setName("Model")
      .setDesc("AI model to use for analysis and chat");

    if (this.plugin.settings.apiProvider === "anthropic") {
      modelSetting.addDropdown((dd) => {
        ANTHROPIC_MODELS.forEach((m) => dd.addOption(m, m));
        dd.setValue(this.plugin.settings.model).onChange(async (value) => {
          this.plugin.settings.model = value;
          await this.plugin.saveSettings();
        });
      });
    } else if (this.plugin.settings.apiProvider === "openai") {
      modelSetting.addDropdown((dd) => {
        OPENAI_MODELS.forEach((m) => dd.addOption(m, m));
        dd.setValue(this.plugin.settings.model).onChange(async (value) => {
          this.plugin.settings.model = value;
          await this.plugin.saveSettings();
        });
      });
    } else {
      modelSetting.addText((text) =>
        text
          .setPlaceholder("e.g. llama3, mistral")
          .setValue(this.plugin.settings.model)
          .onChange(async (value) => {
            this.plugin.settings.model = value.trim();
            await this.plugin.saveSettings();
          })
      );
    }

    // ── Custom endpoint ───────────────────────────────────────────────────────
    if (this.plugin.settings.apiProvider === "custom") {
      new Setting(containerEl)
        .setName("Custom endpoint URL")
        .setDesc(
          "OpenAI-compatible endpoint (e.g. http://localhost:11434/v1/chat/completions)"
        )
        .addText((text) =>
          text
            .setPlaceholder("https://...")
            .setValue(this.plugin.settings.customEndpoint)
            .onChange(async (value) => {
              this.plugin.settings.customEndpoint = value.trim();
              await this.plugin.saveSettings();
            })
        );
    }

    // ── Response language ─────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("Response language")
      .setDesc("Language for AI responses")
      .addDropdown((dd) =>
        dd
          .addOption("zh", "中文")
          .addOption("en", "English")
          .addOption("auto", "Auto (follow the paper)")
          .setValue(this.plugin.settings.responseLanguage)
          .onChange(async (value: PluginSettings["responseLanguage"]) => {
            this.plugin.settings.responseLanguage = value;
            await this.plugin.saveSettings();
          })
      );

    // ── Max context ───────────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("Max context characters")
      .setDesc(
        "Maximum characters of paper text to include in prompts. Longer papers will be truncated. (Default: 80000)"
      )
      .addSlider((sl) =>
        sl
          .setLimits(10000, 200000, 10000)
          .setValue(this.plugin.settings.maxContextChars)
          .setDynamicTooltip()
          .onChange(async (value) => {
            this.plugin.settings.maxContextChars = value;
            await this.plugin.saveSettings();
          })
      );

    // ── Streaming ─────────────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("Stream responses")
      .setDesc("Show AI responses word-by-word as they are generated")
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.streamResponses)
          .onChange(async (value) => {
            this.plugin.settings.streamResponses = value;
            await this.plugin.saveSettings();
          })
      );

    // ── PDF++ integration ─────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("PDF++ integration")
      .setDesc(
        "Enable integration with PDF++ plugin for in-document annotations (requires PDF++ to be installed)"
      )
      .addToggle((tg) =>
        tg
          .setValue(this.plugin.settings.pdfPlusIntegration)
          .onChange(async (value) => {
            this.plugin.settings.pdfPlusIntegration = value;
            await this.plugin.saveSettings();
          })
      );

    // ── Test connection ───────────────────────────────────────────────────────
    new Setting(containerEl)
      .setName("Test connection")
      .setDesc("Send a quick ping to verify your API key works")
      .addButton((btn) =>
        btn
          .setButtonText("Test")
          .setCta()
          .onClick(async () => {
            btn.setButtonText("Testing…").setDisabled(true);
            try {
              await this.plugin.aiClient.testConnection();
              new Notice("✅ API connection successful!");
            } catch (e) {
              new Notice(`❌ Connection failed: ${(e as Error).message}`);
            } finally {
              btn.setButtonText("Test").setDisabled(false);
            }
          })
      );
  }
}
