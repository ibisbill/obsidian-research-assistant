export interface PaperAnalysis {
  title: string;
  summary: string;
  mindMapMermaid: string;   // Mermaid mindmap block content
  keyContributions: string[];
  fullText: string;
  pdfPath: string;
  notePath: string;         // path of the created .md note in the vault
  totalPages: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
}

export type ApiProvider = "anthropic" | "openai" | "custom";
export type ResponseLanguage = "auto" | "zh" | "en";

export interface PluginSettings {
  apiProvider: ApiProvider;
  apiKey: string;
  model: string;
  customEndpoint: string;
  responseLanguage: ResponseLanguage;
  maxContextChars: number;
  streamResponses: boolean;
  pdfPlusIntegration: boolean;
}

export const DEFAULT_SETTINGS: PluginSettings = {
  apiProvider: "anthropic",
  apiKey: "",
  model: "claude-opus-4-5",
  customEndpoint: "",
  responseLanguage: "zh",
  maxContextChars: 80000,
  streamResponses: true,
  pdfPlusIntegration: true,
};

export const ANTHROPIC_MODELS = [
  "claude-opus-4-5",
  "claude-sonnet-4-6",
  "claude-haiku-4-5-20251001",
];

export const OPENAI_MODELS = [
  "gpt-4o",
  "gpt-4o-mini",
  "gpt-4-turbo",
];
