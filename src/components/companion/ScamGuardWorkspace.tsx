import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ClipboardPaste,
  ExternalLink,
  Maximize2,
  Minimize2,
  PhoneCall,
  ShieldAlert,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { analyzeScamMessage } from '../../services/scamDetectionService';
import {
  SCAM_GUARD_COPY,
  SCAM_GUARD_SAMPLES,
} from '../../services/scamGuardTranslations';
import { useAgentX } from '../../state/AgentXContext';
import type { PreferredLanguage } from '../../types/agentx';
import { LANGUAGE_TO_LOCALE } from '../../types/commands';

const TONE_COLORS = ['#c0adff', '#9fd7ff', '#ffcf7b', '#ff9999'] as const;

interface ScamGuardWorkspaceProps {
  embedded?: boolean;
}

export const ScamGuardWorkspace: React.FC<ScamGuardWorkspaceProps> = ({
  embedded = false,
}) => {
  const {
    studentProfile,
    easyModeSettings,
    setScamGuardOpen,
    setCompanionMood,
    setSpeechLocale,
    voice,
    theme,
  } = useAgentX();

  const [lang, setLang] = useState<PreferredLanguage>(
    studentProfile.preferredLanguage || 'en'
  );
  const [largeTextOverride, setLargeTextOverride] = useState<boolean | null>(null);
  const largeText = largeTextOverride ?? easyModeSettings.enabled;
  const setLargeText = (updater: (prev: boolean) => boolean) => {
    setLargeTextOverride((prev) => updater(prev ?? easyModeSettings.enabled));
  };
  const [isExpanded, setIsExpanded] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [checked, setChecked] = useState(false);
  const [clipboardNotice, setClipboardNotice] = useState<string | null>(null);
  const resultRef = useRef<HTMLDivElement | null>(null);

  const copy = SCAM_GUARD_COPY[lang];
  const analysis = analyzeScamMessage(checked ? messageText : '', lang);
  const toneIdx = analysis.level + 1;
  const toneColor = TONE_COLORS[toneIdx];

  // Clear temporary message on unmount so private messages are never retained
  useEffect(() => {
    return () => {
      setMessageText('');
      setChecked(false);
    };
  }, []);

  const syncRobotMood = (level: -1 | 0 | 1 | 2) => {
    if (level === 2) {
      setCompanionMood('error');
    } else if (level === 1) {
      setCompanionMood('confused');
    } else {
      setCompanionMood('idle');
    }
  };

  const runCheck = (overrideText?: string) => {
    const targetText = overrideText ?? messageText;
    if (overrideText !== undefined) {
      setMessageText(overrideText);
    }
    setChecked(true);
    const res = analyzeScamMessage(targetText, lang);
    syncRobotMood(res.level);
    window.setTimeout(() => resultRef.current?.focus(), 40);
  };

  const handlePasteClipboard = async () => {
    setClipboardNotice(null);
    if (!navigator.clipboard?.readText) {
      setClipboardNotice('Clipboard read is unavailable. Paste manually below.');
      return;
    }
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setClipboardNotice('Clipboard is empty. Copy a message first or paste below.');
        return;
      }
      setMessageText(clip.slice(0, 5000));
      setChecked(false);
    } catch {
      setClipboardNotice('Clipboard permission denied. Paste manually below.');
    }
  };

  const handleClear = () => {
    voice.stopSpeaking();
    setMessageText('');
    setChecked(false);
    setClipboardNotice(null);
    setCompanionMood('idle');
  };

  const handleLanguageChange = (next: PreferredLanguage) => {
    setLang(next);
    setSpeechLocale(LANGUAGE_TO_LOCALE[next]);
  };

  const handleReadAdvice = () => {
    if (toneIdx === 0) return;
    // Speak ONLY localized warning signs & advice — never read raw pasted codes/passwords aloud
    const parts = [
      copy.badges[toneIdx],
      copy.headings[toneIdx],
      ...analysis.reasons,
      copy.nextSteps[toneIdx],
    ];
    voice.speak(parts.join('. '), undefined, undefined, {
      allowRemote: false,
      localeOverride: LANGUAGE_TO_LOCALE[lang],
    });
  };

  const headingText =
    toneIdx === 0 && checked ? copy.headingsEmptyPrompt : copy.headings[toneIdx];

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.24 }}
      className={`pointer-events-auto flex w-full flex-col gap-3 rounded-2xl border border-white/15 bg-[#0c101d]/92 p-4 text-left text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
        embedded
          ? 'h-full overflow-y-auto'
          : isExpanded
          ? 'max-h-[82vh] max-w-4xl overflow-y-auto'
          : 'max-h-[65vh] max-w-2xl overflow-y-auto'
      } ${largeText ? 'text-base' : 'text-sm'}`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/12 pb-2.5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-cyan-300" />
          <h2 className="font-display text-sm font-semibold text-white">
            Agent<span className="text-cyan-300">X</span> · Scam Guard
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={lang}
            onChange={(e) => handleLanguageChange(e.target.value as PreferredLanguage)}
            aria-label="Scam Guard Language"
            className="rounded-xl border border-white/15 bg-[#1b2038] px-2.5 py-1 text-xs text-white focus:outline-none"
          >
            <option value="en">English</option>
            <option value="te">తెలుగు</option>
            <option value="hi">हिन्दी</option>
          </select>

          <button
            type="button"
            aria-pressed={largeText}
            onClick={() => setLargeText((p) => !p)}
            className={`rounded-xl border px-2.5 py-1 text-xs font-medium ${
              largeText
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                : 'border-white/15 bg-white/[0.06] text-slate-200 hover:bg-white/12'
            }`}
          >
            {largeText ? copy.standardText : copy.largerText}
          </button>

          {!embedded && (
            <>
              <button
                type="button"
                onClick={() => setIsExpanded((prev) => !prev)}
                aria-label={isExpanded ? 'Compact view' : 'Expand view'}
                title={isExpanded ? 'Compact view' : 'Expand view'}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                voice.stopSpeaking();
                setCompanionMood('idle');
                setScamGuardOpen(false);
              }}
              aria-label="Close Scam Guard"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            </>
          )}
        </div>
      </div>

      {/* Title & Safety Prompt */}
      <div>
        <h3 className="font-display text-base font-bold text-white sm:text-lg">
          {copy.title}
        </h3>
        <p className="mt-0.5 text-xs text-slate-300">{copy.intro}</p>
      </div>

      {/* Two-Column Input & Analysis Grid */}
      <div className="grid gap-3 md:grid-cols-2">
        {/* Left: Input + Fictional Examples */}
        <div className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#151b30]/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="scam-guard-msg" className="text-xs font-semibold text-white">
              {copy.inputLabel}
            </label>
            <button
              type="button"
              onClick={() => void handlePasteClipboard()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.07] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
            >
              <ClipboardPaste className="h-3 w-3 text-cyan-300" />
              <span>{copy.pasteClipboard}</span>
            </button>
          </div>

          {clipboardNotice && (
            <p className="text-[11px] text-amber-200">{clipboardNotice}</p>
          )}

          <textarea
            id="scam-guard-msg"
            rows={4}
            maxLength={5000}
            spellCheck={false}
            autoComplete="off"
            dir="auto"
            value={messageText}
            onChange={(e) => {
              setMessageText(e.target.value);
              setChecked(false);
            }}
            placeholder={copy.placeholder}
            className={`w-full resize-y rounded-xl border border-white/15 bg-[#0c1021] p-2.5 text-white placeholder-slate-400 focus:border-cyan-400/60 focus:outline-none ${
              largeText ? 'text-base' : 'text-xs'
            }`}
          />

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => runCheck()}
              className={`flex-1 rounded-xl px-3 font-bold text-slate-950 transition-colors ${
                largeText ? 'min-h-[48px] text-sm' : 'min-h-[38px] text-xs'
              }`}
              style={{
                background: 'linear-gradient(135deg, #90eee1, #67e8f9)',
              }}
            >
              {copy.check}
            </button>
            <button
              type="button"
              onClick={handleClear}
              className={`rounded-xl border border-white/15 bg-white/[0.07] px-3 font-medium text-slate-200 hover:bg-white/15 ${
                largeText ? 'min-h-[48px] text-sm' : 'min-h-[38px] text-xs'
              }`}
            >
              {copy.clear}
            </button>
          </div>

          <div className="pt-1">
            <p className="mb-1.5 text-[11px] text-slate-400">{copy.tryExample}</p>
            <div className="flex flex-wrap gap-1.5">
              {SCAM_GUARD_SAMPLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => runCheck(s.message[lang])}
                  className="rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                >
                  {s.label[lang]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right: Analysis Result & Voice Advice */}
        <div
          ref={resultRef}
          tabIndex={-1}
          aria-live="polite"
          className="flex flex-col justify-between gap-2.5 rounded-xl border border-white/10 bg-[#151b30]/80 p-3 focus:outline-none"
          style={{ borderTop: `3px solid ${toneColor}` }}
        >
          <div className="space-y-2">
            <div className="text-xs font-bold" style={{ color: toneColor }}>
              {copy.badges[toneIdx]}
            </div>
            <h4 className="font-display text-sm font-bold text-white">
              {headingText}
            </h4>

            {analysis.reasons.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs text-slate-200">
                {analysis.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            )}

            <p className="text-xs leading-relaxed text-slate-300">
              {copy.nextSteps[toneIdx]}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={toneIdx === 0}
              onClick={handleReadAdvice}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.08] px-3 py-2 text-xs font-medium text-white hover:bg-white/15 disabled:opacity-45"
            >
              <Volume2 className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
              <span>{copy.readAdvice}</span>
            </button>
            <button
              type="button"
              onClick={voice.stopSpeaking}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-slate-200 hover:bg-white/15"
            >
              <Square className="h-3 w-3 fill-current" />
              <span>{copy.stop}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Official Indian Fraud Reporting Footer */}
      <footer className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#191b2e]/90 px-3 py-2.5 text-xs text-slate-200">
        <p className="flex-1 text-[11px] leading-snug text-slate-300">{copy.help}</p>
        <div className="flex items-center gap-2">
          <a
            href="tel:1930"
            className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/25"
          >
            <PhoneCall className="h-3.5 w-3.5" />
            <span>1930</span>
          </a>
          <a
            href="https://cybercrime.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1.5 text-xs font-medium text-cyan-200 hover:bg-white/15"
          >
            <span>cybercrime.gov.in</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </footer>

      <p className="text-[10px] leading-snug text-slate-400">{copy.privacy}</p>
    </motion.div>
  );
};
