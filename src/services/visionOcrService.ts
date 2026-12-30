import { createWorker, type Worker } from 'tesseract.js';
import type { PreferredLanguage } from '../types/agentx';

const TESSERACT_LANG_MAP: Record<PreferredLanguage, string> = {
  en: 'eng',
  te: 'tel',
  hi: 'hin',
};

export interface OcrExtractionResult {
  text: string;
  confidence: number;
}

let activeWorker: Worker | null = null;
let activeLangCode: string | null = null;

async function getOcrWorker(
  langCode: string,
  onProgress?: (pct: number, status: string) => void
): Promise<Worker> {
  if (activeWorker && activeLangCode === langCode) {
    return activeWorker;
  }

  if (activeWorker) {
    await activeWorker.terminate();
    activeWorker = null;
    activeLangCode = null;
  }

  onProgress?.(5, `Loading ${langCode.toUpperCase()} OCR model...`);
  const worker = await createWorker(langCode, 1, {
    logger: (m) => {
      if (typeof m.progress === 'number') {
        const pct = Math.round(m.progress * 100);
        onProgress?.(pct, m.status || 'Processing...');
      }
    },
  });

  activeWorker = worker;
  activeLangCode = langCode;
  return worker;
}

export async function extractTextFromImage(
  imageSource: string | HTMLCanvasElement | Blob,
  language: PreferredLanguage,
  onProgress?: (pct: number, status: string) => void
): Promise<OcrExtractionResult> {
  const langCode = TESSERACT_LANG_MAP[language] || 'eng';
  const worker = await getOcrWorker(langCode, onProgress);
  const { data } = await worker.recognize(imageSource);

  const cleaned = (data.text || '').trim();
  const confidence =
    typeof data.confidence === 'number' ? Math.round(data.confidence) : 0;

  return {
    text: cleaned,
    confidence,
  };
}

export async function terminateOcrWorker(): Promise<void> {
  if (activeWorker) {
    await activeWorker.terminate();
    activeWorker = null;
    activeLangCode = null;
  }
}

/**
 * Masks OTPs, PINs, passwords, CVVs, and long phone/account numbers
 * before reading extracted text aloud by default.
 */
export function maskSensitiveTokens(raw: string): string {
  return raw
    .replace(
      /\b(otp|pin|cvv|password|passcode|verification\s*code)\b(\s*[:=-]?\s*)([a-z0-9-]{3,12})/gi,
      '$1$2[masked]'
    )
    .replace(/\b\d{10,16}\b/g, '[masked number]')
    .replace(/\b\d{4,8}\b/g, '[masked code]');
}
