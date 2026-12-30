import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ClipboardPaste, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { handsFreeClient, type ScamGuardResult } from '../../services/handsFreeClient';
import { useAgentX } from '../../state/AgentXContext';

function localFallbackScamCheck(text: string): ScamGuardResult {
  const cleaned = text.trim();
  if (cleaned.length < 6) {
    return {
      riskLevel: 'Insufficient information',
      warningSigns: [],
      explanation: 'The provided text is too short to evaluate reliably.',
      recommendedAction: 'Paste the full message text for a clearer check.',
      disclaimer:
        'Local heuristic check only. Never treat any automated check as a guarantee of safety.',
    };
  }

  const lower = cleaned.toLowerCase();
  const warnings: string[] = [];
  let score = 0;

  if (/\b(otp|one[\s-]*time\s*password|verification\s*code)\b/i.test(cleaned)) {
    warnings.push('Requests an OTP or verification code');
    score += 3;
  }
  if (/\b(pin|cvv|atm\s*pin|upi\s*pin|bank\s*password)\b/i.test(cleaned)) {
    warnings.push('Requests banking PIN or password');
    score += 3;
  }
  if (/\b(blocked|suspended|kyc|urgent|24\s*hours)\b/i.test(cleaned)) {
    warnings.push('Urgent account suspension or KYC threat');
    score += 2;
  }
  if (/\b(bit\.ly|tinyurl\.com|t\.co|cutt\.ly|rb\.gy)\b/i.test(lower)) {
    warnings.push('Contains a shortened URL');
    score += 2;
  }
  if (/\b(lottery|won\s*a\s*prize|processing\s*fee|advance\s*fee)\b/i.test(cleaned)) {
    warnings.push('Fake prize or advance-fee indicator');
    score += 2;
  }

  if (score >= 4) {
    return {
      riskLevel: 'High risk',
      warningSigns: warnings,
      explanation:
        'Strong scam indicators detected (OTP/PIN requests, urgent threats, or suspicious links).',
      recommendedAction:
        'Do not click links or share OTPs/PINs. Verify via official channels.',
      disclaimer:
        'Local heuristic check only. Never treat any automated check as a guarantee of safety.',
    };
  }

  if (score >= 2) {
    return {
      riskLevel: 'Suspicious',
      warningSigns: warnings,
      explanation: 'Contains warning signs commonly seen in phishing or spam.',
      recommendedAction: 'Verify the sender independently before acting.',
      disclaimer:
        'Local heuristic check only. Never treat any automated check as a guarantee of safety.',
    };
  }

  return {
    riskLevel: 'Low apparent risk',
    warningSigns: warnings,
    explanation:
      'No common scam rules matched, though automated checks cannot guarantee safety.',
    recommendedAction: 'Stay cautious with unexpected links or requests.',
    disclaimer:
      'Local heuristic check only. Never treat any automated check as a guarantee of safety.',
  };
}

export const ScamGuardModal: React.FC = () => {
  const { scamGuardOpen, setScamGuardOpen, setCompanionMood } = useAgentX();
  const [messageText, setMessageText] = useState('');
  const [result, setResult] = useState<ScamGuardResult | null>(null);
  const [clipboardError, setClipboardError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  if (!scamGuardOpen) return null;

  const handleReadClipboardOnce = async () => {
    setClipboardError(null);
    if (!navigator.clipboard?.readText) {
      setClipboardError('Clipboard read is unavailable. Paste the message below.');
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setClipboardError('Clipboard is empty. Copy the message first or paste it below.');
        return;
      }
      setMessageText(clip.slice(0, 3500));
    } catch {
      setClipboardError('Clipboard permission denied. Paste the message manually below.');
    }
  };

  const handleAnalyze = async () => {
    if (!messageText.trim()) return;
    setChecking(true);
    setCompanionMood('thinking');
    try {
      const res = await handsFreeClient.analyzeScamMessage(messageText, true);
      setResult(res);
      setCompanionMood(res.riskLevel === 'High risk' ? 'error' : 'success');
    } catch {
      const localRes = localFallbackScamCheck(messageText);
      setResult(localRes);
      setCompanionMood(localRes.riskLevel === 'High risk' ? 'error' : 'success');
    } finally {
      setChecking(false);
    }
  };

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        role="dialog"
        aria-modal="true"
        aria-labelledby="scam-guard-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96 }}
          className="glass-panel w-full max-w-lg space-y-4 rounded-2xl border border-white/15 bg-[#0b0e19]/95 p-5"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-5 w-5 text-amber-300" />
              <div>
                <h2
                  id="scam-guard-title"
                  className="font-display text-base font-semibold text-white"
                >
                  AgentX Scam Guard (Local Check)
                </h2>
                <p className="text-[11px] text-slate-400">
                  Analyzes only the message you explicitly paste or authorize. Never monitors continuously.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setScamGuardOpen(false)}
              aria-label="Close Scam Guard"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void handleReadClipboardOnce()}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-cyan-300" />
              <span>Read Clipboard Once (With Permission)</span>
            </button>
          </div>

          {clipboardError && (
            <p className="text-xs text-amber-300">{clipboardError}</p>
          )}

          <textarea
            rows={4}
            value={messageText}
            onChange={(e) => setMessageText(e.target.value)}
            placeholder="Paste a suspicious SMS, WhatsApp message, or link here..."
            className="w-full rounded-xl border border-white/15 bg-black/40 p-3 text-xs text-white placeholder-slate-500 focus:border-white/30 focus:outline-none"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={!messageText.trim() || checking}
              onClick={() => void handleAnalyze()}
              className="rounded-xl bg-amber-500/25 px-4 py-2 text-xs font-semibold text-amber-100 hover:bg-amber-500/35 disabled:opacity-40"
            >
              {checking ? 'Checking...' : 'Check Message'}
            </button>
          </div>

          {result && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-cyan-300" />
                  Risk Level:
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    result.riskLevel === 'High risk'
                      ? 'bg-rose-500/25 text-rose-200'
                      : result.riskLevel === 'Suspicious'
                      ? 'bg-amber-500/25 text-amber-200'
                      : 'bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  {result.riskLevel}
                </span>
              </div>

              {result.warningSigns.length > 0 && (
                <ul className="list-disc space-y-0.5 pl-4 text-slate-300">
                  {result.warningSigns.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}

              <p className="text-slate-200">{result.explanation}</p>
              <p className="text-cyan-200">
                <strong>Recommended:</strong> {result.recommendedAction}
              </p>
              <p className="text-[10px] text-slate-500">{result.disclaimer}</p>
            </div>
          )}
        </motion.div>
      </div>
    </AnimatePresence>
  );
};
