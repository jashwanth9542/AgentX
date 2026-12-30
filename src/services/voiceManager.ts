import type { SpeechLocale } from '../types/commands';
import { maskSensitiveTokens } from './visionOcrService';

export interface VoiceOptionInfo {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function getAvailableVoices(): VoiceOptionInfo[] {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices().map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
    localService: v.localService,
  }));
}

export function subscribeVoicesChanged(callback: () => void): () => void {
  if (!isSpeechSynthesisSupported()) return () => {};
  const synth = window.speechSynthesis;
  synth.addEventListener?.('voiceschanged', callback);
  return () => {
    synth.removeEventListener?.('voiceschanged', callback);
  };
}

/**
 * Selects the best available browser voice for the requested locale.
 * - Prioritizes local voices (`localService === true`) for privacy.
 * - Only uses a remote voice when explicitly chosen by the user and `allowRemote` is true.
 * - Never fabricates unavailable voices or silently picks a mismatched language.
 */
export function selectBestVoice(
  locale: SpeechLocale,
  preferredVoiceURI?: string,
  options?: { allowRemote?: boolean; voices?: SpeechSynthesisVoice[] }
): SpeechSynthesisVoice | null {
  const voices =
    options?.voices ??
    (isSpeechSynthesisSupported() ? window.speechSynthesis.getVoices() : []);
  if (voices.length === 0) return null;

  const allowRemote = options?.allowRemote ?? true;

  if (preferredVoiceURI) {
    const exactPref = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (exactPref && (exactPref.localService || allowRemote)) {
      return exactPref;
    }
  }

  const lowerLocale = locale.toLowerCase();
  const langPrefix = lowerLocale.slice(0, 2);

  // Filter local-first pool for privacy
  const localVoices = voices.filter((v) => v.localService);
  const searchPool = localVoices.length > 0 ? localVoices : allowRemote ? voices : [];
  if (searchPool.length === 0) return null;

  // 1. Exact locale match (en-IN, te-IN, hi-IN), preferring natural Indian voices
  const exactMatches = searchPool.filter(
    (v) => v.lang.toLowerCase() === lowerLocale
  );
  if (exactMatches.length > 0) {
    const natural = exactMatches.find((v) =>
      /natural|microsoft|google|heera|ravi|neerja|prabhat|swara|madhur|shruti|mohan/i.test(
        v.name
      )
    );
    return natural ?? exactMatches[0];
  }

  // 2. Language prefix match (en-*, te-*, hi-*)
  const prefixMatches = searchPool.filter((v) =>
    v.lang.toLowerCase().startsWith(langPrefix)
  );
  if (prefixMatches.length > 0) {
    const indianNamed = prefixMatches.find((v) =>
      /india|hindi|telugu/i.test(v.name)
    );
    return indianNamed ?? prefixMatches[0];
  }

  // 3. Do not silently select an incorrect language for Telugu/Hindi if none is installed
  if (langPrefix !== 'en') {
    return null;
  }

  return searchPool[0] ?? null;
}

/**
 * Formats text naturally for human-like speech synthesis:
 * - Strips URLs, Markdown, and technical prefixes
 * - Formats currency (₹), 24-hour times, and masks sensitive codes
 */
export function sanitizeSpeechText(raw: string): string {
  let text = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/[`*_#>~|]/g, '')
    .replace(/\[Local Demo Mode\]/gi, '')
    .replace(/₹\s*(\d[\d,]*)/g, '$1 rupees')
    .replace(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g, (_m, hStr, mStr) => {
      const h = Number(hStr);
      const min = Number(mStr);
      const period = h >= 12 ? 'PM' : 'AM';
      const h12 = h % 12 === 0 ? 12 : h % 12;
      return min === 0 ? `${h12} ${period}` : `${h12}:${mStr} ${period}`;
    });

  text = maskSensitiveTokens(text);
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Splits longer responses into natural sentence chunks for smoother cadence.
 */
export function splitSpeechChunks(cleanText: string): string[] {
  const trimmed = cleanText.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .split(/(?<=[.!?।])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [trimmed];
}
