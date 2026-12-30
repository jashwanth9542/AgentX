import type { PreferredLanguage } from '../types/agentx';
import { SCAM_REASON_STRINGS } from './scamGuardTranslations';

export type ScamRiskLevel = -1 | 0 | 1 | 2;

export type ScamReasonKey = keyof typeof SCAM_REASON_STRINGS;

export interface ScamAnalysisResult {
  level: ScamRiskLevel;
  reasonKeys: ScamReasonKey[];
  reasons: string[];
}

/**
 * Local heuristic scam detection engine converted directly from AgentX-Scam-Guard.html.
 * Runs 100% locally in the browser, never opens URLs, and never stores private messages.
 */
export function analyzeScamMessage(
  raw: string,
  language: PreferredLanguage = 'en'
): ScamAnalysisResult {
  const s = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u200b-\u200f\u202a-\u202e\ufeff]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const reasonKeys: ScamReasonKey[] = [];
  if (!s) {
    return { level: -1, reasonKeys, reasons: [] };
  }

  const secret = s.split(/[.!?।;\n]/).some(
    (c) =>
      /(\botp\b|o[ .-]?t[ .-]?p\b|\bpin\b|password|cvv|verification code|ఓటీపీ|పిన్|ఓటిపి|ओटीपी|पासवर्ड|पिन)/u.test(
        c
      ) &&
      /(send|share|tell|provide|reply|enter|forward|reveal|give|bata|bhej|cheppu|pampu|చెప్ప|పంప|ఇవ్వ|भेज|बत|शेयर|दें|दर्ज)/u.test(
        c
      ) &&
      !/(never|do not|don.t|should not|मत |नहीं|न करें|వద్దు|చెప్పక|పంపక|చేయక|mat (bhej|bata|kar))/u.test(
        c
      )
  );

  const prize = /prize|lottery|winner|you (have )?won|jackpot|బహుమతి|లాటరీ|इनाम|लॉटरी/.test(
    s
  );
  const job = /job|hiring|recruit|joining|internship|ఉద్యోగ|నౌకరీ|नौकरी|भर्ती/.test(s);
  let pay =
    /\b(pay|fee|fees|deposit|transfer|send money|payment)\b|send ₹|చెల్లి|ఫీజు|పైసలు పంప|फीस|भुगतान|जमा कर|₹\s*\d+\s*भेज|पैसे भेज/.test(
      s
    );

  if (
    job &&
    !prize &&
    pay &&
    !/\b(fees?|deposit|transfer|pay (?:us|now|₹|rs))\b|ఫీజు|చెల్లి|फीस|जमा कर|पैसे भेज/.test(
      s
    )
  ) {
    pay = false;
  }

  const urgent =
    /immediately|urgent|within \d+ minutes|last chance|account.{0,25}(blocked|suspended)|వెంటనే|బ్లాక్|तुरंत|खाता बंद/.test(
      s
    );
  const link =
    /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|in|org|example|ly|net|io)\b)/.test(s);
  const odd =
    /(bit\.ly|tinyurl\.com|t\.co|shorturl\.at|is\.gd)\/|xn--|https?:\/\/(?:\d{1,3}\.){3}\d|https?:\/\/[^/\s]+@/.test(
      s
    );
  const remote =
    /(install|download|allow|enable|ఇన్స్టాల్|इंस्टॉल)/.test(s) &&
    /anydesk|teamviewer|remote access|screen shar|\.apk/.test(s);

  if (secret) reasonKeys.push('secret');
  if (prize && pay) reasonKeys.push('prizePay');
  else if (job && pay) reasonKeys.push('jobPay');
  else if (prize) reasonKeys.push('prizeOnly');
  if (remote) reasonKeys.push('remote');
  if (urgent) reasonKeys.push('urgent');
  if (odd) reasonKeys.push('oddLink');
  else if (link && /kyc|verify|login|claim|refund|update|ధృవీక|सत्याप/.test(s)) {
    reasonKeys.push('verifyLink');
  }

  const level: ScamRiskLevel =
    secret || remote || ((prize || job) && pay) || (urgent && (pay || odd))
      ? 2
      : reasonKeys.length > 0
      ? 1
      : 0;

  const reasons = reasonKeys.map(
    (k) => SCAM_REASON_STRINGS[k]?.[language] ?? SCAM_REASON_STRINGS[k].en
  );

  return { level, reasonKeys, reasons };
}
