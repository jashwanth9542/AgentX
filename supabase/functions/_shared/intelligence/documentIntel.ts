/**
 * Phase 5: Advanced Document Intelligence helpers.
 *
 * Security guarantees:
 * - Explicitly rejects executable/script/macro formats (.exe, .sh, .ps1, .bat, .docm, .xlsm, .pptm, .js).
 * - Never executes macros, formulas, or embedded scripts.
 * - Treats all extracted text strictly as untrusted data.
 * - Produces structure-aware bounded chunks preserving page numbers & section headings.
 */

import { detectPromptInjectionMarkers } from './contextAssist.ts';

export type DocumentFormatKind = 'plain_text' | 'structured_data' | 'office_binary' | 'pdf' | 'image_ocr' | 'unsupported';

const FORBIDDEN_EXTENSIONS = /\.(exe|dll|bat|cmd|ps1|sh|msi|vbs|js|jar|docm|xlsm|pptm|scr)$/i;

export interface DocumentFormatInfo {
  supported: boolean;
  kind: DocumentFormatKind;
  requiresClientOrMultimodalExtraction: boolean;
  reason?: string;
}

export function classifyDocumentFormat(fileName: string, mimeType: string): DocumentFormatInfo {
  const name = fileName.trim().toLowerCase();
  const mime = mimeType.trim().toLowerCase();

  if (FORBIDDEN_EXTENSIONS.test(name)) {
    return {
      supported: false,
      kind: 'unsupported',
      requiresClientOrMultimodalExtraction: false,
      reason: 'Executable, script, and macro-enabled files are strictly blocked.',
    };
  }
  if (mime === 'text/plain' || mime === 'text/markdown' || /\.(txt|md)$/i.test(name)) {
    return { supported: true, kind: 'plain_text', requiresClientOrMultimodalExtraction: false };
  }
  if (mime === 'text/csv' || mime === 'application/json' || /\.(csv|json)$/i.test(name)) {
    return { supported: true, kind: 'structured_data', requiresClientOrMultimodalExtraction: false };
  }
  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    return { supported: true, kind: 'pdf', requiresClientOrMultimodalExtraction: true };
  }
  if (
    mime.includes('wordprocessingml') ||
    mime.includes('spreadsheetml') ||
    mime.includes('presentationml') ||
    /\.(docx|xlsx|pptx)$/i.test(name)
  ) {
    return { supported: true, kind: 'office_binary', requiresClientOrMultimodalExtraction: true };
  }
  if (mime.startsWith('image/') && /(png|jpeg|jpg|webp)/.test(mime)) {
    return { supported: true, kind: 'image_ocr', requiresClientOrMultimodalExtraction: true };
  }
  return {
    supported: false,
    kind: 'unsupported',
    requiresClientOrMultimodalExtraction: false,
    reason: `Unsupported document format "${mime || name}".`,
  };
}

export interface StructuredChunk {
  chunkIndex: number;
  pageNumber: number | null;
  section: string | null;
  content: string;
  tokenEstimate: number;
  injectionWarning: boolean;
}

/**
 * Splits text into bounded chunks while preserving markdown headings & explicit
 * page markers (e.g., `--- Page 3 ---` or form-feed `\f`).
 */
export function chunkDocumentWithReferences(
  rawText: string,
  options: { maxChars?: number; overlap?: number; maxChunks?: number } = {},
): StructuredChunk[] {
  const maxChars = Math.min(Math.max(400, options.maxChars ?? 1800), 4000);
  const overlap = Math.min(Math.max(0, options.overlap ?? 180), Math.floor(maxChars / 2));
  const maxChunks = Math.min(Math.max(1, options.maxChunks ?? 40), 60);

  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];

  const chunks: StructuredChunk[] = [];
  let currentPage: number | null = null;
  let currentSection: string | null = null;
  let start = 0;

  while (start < normalized.length && chunks.length < maxChunks) {
    const end = Math.min(normalized.length, start + maxChars);
    const slice = normalized.slice(start, end);

    const pageMatch = slice.match(/(?:^|\n)(?:---\s*page\s+(\d+)\s*---|page\s+(\d+)\s*:)/i);
    if (pageMatch) currentPage = Number(pageMatch[1] ?? pageMatch[2]);
    else if (slice.includes('\f') && currentPage !== null) currentPage += 1;

    const headingMatch = slice.match(/(?:^|\n)#{1,3}\s+([^\n]{2,80})/);
    if (headingMatch) currentSection = headingMatch[1].trim();

    chunks.push({
      chunkIndex: chunks.length,
      pageNumber: currentPage,
      section: currentSection,
      content: slice,
      tokenEstimate: Math.ceil(slice.length / 4),
      injectionWarning: detectPromptInjectionMarkers(slice),
    });

    if (end >= normalized.length) break;
    start = Math.max(0, end - overlap);
  }

  return chunks;
}

export interface ExtractedDocumentSignals {
  deadlines: string[];
  actionItems: string[];
  tableSummary: { rowCount: number; columns: string[] } | null;
  injectionDetected: boolean;
}

export function extractDocumentSignals(text: string, mimeOrExt = ''): ExtractedDocumentSignals {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const deadlines: string[] = [];
  const actionItems: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;
    if (
      /\b(deadline|due\s+(?:date|by|on)|submit\s+(?:by|before)|exam\s+(?:date|on))\b/i.test(t) ||
      /\b\d{4}-\d{2}-\d{2}\b/.test(t)
    ) {
      if (deadlines.length < 15) deadlines.push(t.slice(0, 180));
    }
    if (/^(?:[-*]\s*\[ \]|TODO:|ACTION:|\d+\.\s+(?:submit|complete|prepare|review|send|finish))/i.test(t)) {
      if (actionItems.length < 15) actionItems.push(t.slice(0, 180));
    }
  }

  let tableSummary: { rowCount: number; columns: string[] } | null = null;
  if (/csv/i.test(mimeOrExt)) {
    const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
    if (nonEmpty.length > 0) {
      tableSummary = {
        rowCount: Math.max(0, nonEmpty.length - 1),
        columns: nonEmpty[0].split(',').map((c) => c.trim().slice(0, 60)).slice(0, 20),
      };
    }
  }

  return {
    deadlines,
    actionItems,
    tableSummary,
    injectionDetected: detectPromptInjectionMarkers(text),
  };
}
