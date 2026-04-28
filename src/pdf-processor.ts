import { TFile, Vault } from "obsidian";

// eslint-disable-next-line @typescript-eslint/no-var-requires
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");

export interface PdfExtractionResult {
  text: string;
  totalPages: number;
  title: string;
  authors: string[];
}

let workerConfigured = false;

export async function extractPdfText(
  vault: Vault,
  file: TFile,
  pluginDir: string   // e.g. ".obsidian/plugins/research-paper-assistant"
): Promise<PdfExtractionResult> {
  if (!workerConfigured) {
    // Build a file:// URL pointing to the worker bundled in the plugin folder.
    // vault.adapter.getResourcePath() returns an app:// URL that Electron can load.
    const adapter = (vault as any).adapter;
    const workerSrc: string = adapter.getResourcePath
      ? adapter.getResourcePath(`${pluginDir}/pdf.worker.min.js`)
      : `file://${adapter.basePath}/${pluginDir}/pdf.worker.min.js`;

    pdfjsLib.GlobalWorkerOptions.workerSrc = workerSrc;
    workerConfigured = true;
  }

  const arrayBuffer = await vault.readBinary(file);
  const uint8Array = new Uint8Array(arrayBuffer);

  const loadingTask = pdfjsLib.getDocument({ data: uint8Array });
  const pdfDoc = await loadingTask.promise;

  const totalPages: number = pdfDoc.numPages;
  const pageTexts: string[] = [];

  for (let i = 1; i <= totalPages; i++) {
    const page = await pdfDoc.getPage(i);
    const content = await page.getTextContent();
    const pageText = (content.items as Array<{ str: string }>)
      .map((item) => item.str)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    pageTexts.push(pageText);
  }

  const fullText = pageTexts.join("\n\n");

  let title = file.basename;
  let authors: string[] = [];
  try {
    const meta = await pdfDoc.getMetadata();
    if ((meta?.info as any)?.Title) title = (meta.info as any).Title as string;
    if ((meta?.info as any)?.Author) authors = [(meta.info as any).Author as string];
  } catch {
    // metadata unavailable
  }

  return { text: fullText, totalPages, title, authors };
}

export function chunkText(text: string, maxChars: number, overlap = 500): string[] {
  if (text.length <= maxChars) return [text];
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    const end = Math.min(start + maxChars, text.length);
    chunks.push(text.slice(start, end));
    if (end === text.length) break;
    start = end - overlap;
  }
  return chunks;
}
