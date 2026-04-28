import { PluginSettings, ChatMessage, ResponseLanguage } from "./types";

// ── Prompt builders ────────────────────────────────────────────────────────────

function langInstruction(lang: ResponseLanguage): string {
  if (lang === "zh") return "请用中文回答。所有节点文字也用中文。";
  if (lang === "en") return "Please respond in English.";
  return "Respond in the same language as the paper.";
}

export function buildAnalysisPrompt(
  paperText: string,
  lang: ResponseLanguage
): string {
  const langNote = langInstruction(lang);
  return `You are an expert research paper analyst. Analyze the paper below and produce a structured response.

${langNote}

**Paper content:**
---
${paperText}
---

Produce your response in the EXACT XML format below. Do not add anything outside the XML tags.

<analysis>
<mindmap>
mindmap
  root((Paper Title Here))
    Core Problem
      What problem is solved
      Why it matters
    Methodology
      Main approach
      Key innovation 1
      Key innovation 2
    Experiments
      Dataset and setup
      Key result 1
      Key result 2
    Conclusions
      Main takeaway
      Limitations
      Future directions
</mindmap>

<summary>
3–5 sentence plain-language summary of what this paper is about, its main contribution, and why it matters. Write as if explaining to a smart colleague outside this exact specialization.
</summary>

<contributions>
- Contribution 1
- Contribution 2
- Contribution 3
</contributions>
</analysis>

IMPORTANT rules for the mindmap block:
- The mindmap block contains ONLY the mermaid diagram text, no backticks, no "mermaid" label.
- Start with "mindmap" on the first line.
- Use exactly 2 spaces per indentation level.
- Root node MUST use double parentheses: root((Title))
- Keep each label under 35 characters.
- No special characters: no quotes, brackets, colons, or pipes inside node labels.
- Replace any such characters with a space or omit them.`;
}

export function buildSystemPrompt(
  paperTitle: string,
  paperText: string,
  lang: ResponseLanguage
): string {
  const langNote = langInstruction(lang);
  return `You are an expert research assistant helping a user deeply understand a research paper.

${langNote}

**Paper title:** ${paperTitle}

**Full paper text (may be truncated for very long papers):**
---
${paperText}
---

Guidelines:
- Answer questions about this paper specifically, citing relevant sections when possible.
- Be concise but thorough. Use bullet points for lists.
- When quoting a specific passage, wrap it with 【quote】...【/quote】 markers.
- If asked about figures, tables, or equations, reference them by label (e.g. "Table 2", "Figure 3").`;
}

// ── SSE stream parser ─────────────────────────────────────────────────────────

async function* readSSEStream(
  response: Response,
  provider: "anthropic" | "openai" | "custom"
): AsyncGenerator<string> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6).trim();
      if (data === "[DONE]") return;

      try {
        const json = JSON.parse(data);
        let delta = "";
        if (provider === "anthropic") {
          if (json.type === "content_block_delta") {
            delta = json.delta?.text ?? "";
          }
        } else {
          // OpenAI-compatible (vLLM, custom, etc.)
          delta = json.choices?.[0]?.delta?.content ?? "";
        }
        if (delta) yield delta;
      } catch {
        // non-JSON SSE line, skip
      }
    }
  }
}

// ── Main client class ─────────────────────────────────────────────────────────

export class AiClient {
  constructor(private settings: PluginSettings) {}

  private isAnthropicFormat(): boolean {
    if (this.settings.apiProvider === "anthropic") return true;
    if (this.settings.apiProvider === "openai") return false;
    // Custom endpoint: if model starts with "claude", use Anthropic wire format
    return this.settings.model.toLowerCase().startsWith("claude");
  }

  private getEndpoint(): string {
    if (this.settings.apiProvider === "anthropic") {
      return "https://api.anthropic.com/v1/messages";
    }
    if (this.settings.apiProvider === "openai") {
      return "https://api.openai.com/v1/chat/completions";
    }
    return this.settings.customEndpoint;
  }

  private buildHeaders(): Record<string, string> {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (this.settings.apiProvider === "anthropic") {
      headers["x-api-key"] = this.settings.apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else if (this.settings.apiProvider === "openai") {
      headers["Authorization"] = `Bearer ${this.settings.apiKey}`;
    } else if (this.isAnthropicFormat()) {
      // Custom Anthropic-compatible proxy — same headers as Anthropic
      headers["x-api-key"] = this.settings.apiKey;
      headers["anthropic-version"] = "2023-06-01";
    } else {
      // Custom OpenAI-compatible endpoint (vLLM, One Hub OpenAI group, etc.)
      headers["Authorization"] = `Bearer ${this.settings.apiKey}`;
    }

    return headers;
  }

  private buildBody(
    systemPrompt: string,
    messages: ChatMessage[],
    stream: boolean
  ): object {
    const msgs = messages.map((m) => ({ role: m.role, content: m.content }));

    if (this.isAnthropicFormat()) {
      return {
        model: this.settings.model,
        max_tokens: 4096,
        stream,
        system: systemPrompt || undefined,
        messages: msgs,
      };
    }

    // OpenAI-compatible
    return {
      model: this.settings.model,
      max_tokens: 4096,
      stream,
      messages: systemPrompt
        ? [{ role: "system", content: systemPrompt }, ...msgs]
        : msgs,
    };
  }

  private formatError(status: number, body: string): string {
    // Truncate HTML error pages to something readable
    if (body.trimStart().startsWith("<")) {
      const title = body.match(/<title[^>]*>(.*?)<\/title>/i)?.[1] ?? "";
      return `HTTP ${status}${title ? ` — ${title}` : ""} (server returned HTML, check endpoint URL)`;
    }
    return `HTTP ${status}: ${body.slice(0, 300)}`;
  }

  async complete(systemPrompt: string, messages: ChatMessage[]): Promise<string> {
    const response = await fetch(this.getEndpoint(), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(this.buildBody(systemPrompt, messages, false)),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(this.formatError(response.status, body));
    }

    const json = await response.json();

    if (this.isAnthropicFormat()) {
      return (json.content as Array<{ text: string }>)
        .map((c) => c.text)
        .join("");
    }
    return json.choices[0].message.content as string;
  }

  async *stream(
    systemPrompt: string,
    messages: ChatMessage[]
  ): AsyncGenerator<string> {
    const response = await fetch(this.getEndpoint(), {
      method: "POST",
      headers: this.buildHeaders(),
      body: JSON.stringify(this.buildBody(systemPrompt, messages, true)),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(this.formatError(response.status, body));
    }

    const provider = this.isAnthropicFormat() ? "anthropic" : "openai";
    yield* readSSEStream(response, provider);
  }

  async testConnection(): Promise<void> {
    await this.complete("You are a helpful assistant.", [
      { role: "user", content: "Reply with OK.", timestamp: 0 },
    ]);
  }
}
