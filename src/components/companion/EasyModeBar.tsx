import React from 'react';
import {
  Calendar,
  ExternalLink,
  HelpCircle,
  Mic,
  MicOff,
  RotateCcw,
  Square,
  X,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import { LOCALE_LABELS, type SpeechLocale } from '../../types/commands';

export const EasyModeBar: React.FC = () => {
  const {
    easyModeSettings,
    updateEasyModeSettings,
    speechLocale,
    setSpeechLocale,
    voice,
    submitDemoCommand,
    setPlanMyDayOpen,
    pendingLaunchResult,
    dismissPendingLaunch,
    lastDemoNotice,
  } = useAgentX();

  if (!easyModeSettings.enabled) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/20 bg-[#080b14]/95 p-4 backdrop-blur-xl sm:p-5"
      role="region"
      aria-label="Easy Mode Accessibility Controls"
    >
      <div className="mx-auto flex max-w-4xl flex-col gap-3">
        {/* Top Row: One clear instruction + Language + Slower Speech + Exit */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-medium text-white sm:text-base">
            {voice.isListening
              ? 'Listening... Speak your command now.'
              : lastDemoNotice || 'Tap Speak or choose a simple action below.'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={speechLocale}
              onChange={(e) => setSpeechLocale(e.target.value as SpeechLocale)}
              aria-label="Voice Language"
              className="min-h-[48px] rounded-xl border border-white/20 bg-slate-900 px-3 text-sm text-white"
            >
              {(Object.keys(LOCALE_LABELS) as SpeechLocale[]).map((loc) => (
                <option key={loc} value={loc}>
                  {LOCALE_LABELS[loc]}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() =>
                updateEasyModeSettings({
                  slowerSpeech: !easyModeSettings.slowerSpeech,
                })
              }
              className={`min-h-[48px] rounded-xl border px-3 text-sm font-medium ${
                easyModeSettings.slowerSpeech
                  ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                  : 'border-white/20 bg-white/10 text-slate-200'
              }`}
            >
              Slow Speech: {easyModeSettings.slowerSpeech ? 'On' : 'Off'}
            </button>

            <button
              type="button"
              onClick={() => updateEasyModeSettings({ enabled: false })}
              aria-label="Exit Easy Mode"
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-sm text-white hover:bg-white/20"
            >
              <X className="h-4 w-4" />
              <span>Standard View</span>
            </button>
          </div>
        </div>

        {pendingLaunchResult && (
          <a
            href={pendingLaunchResult.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={dismissPendingLaunch}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-cyan-500/30 px-5 py-3 text-base font-semibold text-cyan-100 ring-1 ring-cyan-400/60 hover:bg-cyan-500/40"
          >
            <ExternalLink className="h-5 w-5" />
            <span>Open {pendingLaunchResult.label}</span>
          </a>
        )}

        {/* Main Controls: Large Mic + Repeat + Stop + Simple Actions */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={voice.toggleListening}
            className={`inline-flex min-h-[52px] items-center gap-2.5 rounded-2xl px-6 text-base font-semibold transition-all ${
              voice.isListening
                ? 'bg-cyan-500 text-slate-950 ring-2 ring-cyan-300'
                : 'bg-violet-500 text-white hover:bg-violet-400'
            }`}
          >
            {voice.isListening ? (
              <>
                <Mic className="h-5 w-5 animate-pulse" />
                <span>Stop Mic</span>
              </>
            ) : (
              <>
                <MicOff className="h-5 w-5" />
                <span>Tap to Speak</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!voice.lastSpokenText}
            onClick={voice.repeatLastResponse}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20 disabled:opacity-40"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Repeat</span>
          </button>

          {voice.isSpeaking && (
            <button
              type="button"
              onClick={voice.stopSpeaking}
              className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl bg-rose-500/30 px-4 text-sm font-semibold text-rose-100"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>Stop Speaking</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => submitDemoCommand('Open WhatsApp')}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-emerald-500/20 px-4 text-sm font-medium text-emerald-100 hover:bg-emerald-500/30"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Open WhatsApp</span>
          </button>

          <button
            type="button"
            onClick={() => submitDemoCommand('Open YouTube')}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-rose-500/20 px-4 text-sm font-medium text-rose-100 hover:bg-rose-500/30"
          >
            <ExternalLink className="h-4 w-4" />
            <span>Open YouTube</span>
          </button>

          <button
            type="button"
            onClick={() => submitDemoCommand('Remind me to drink water in 5 minutes')}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-amber-500/20 px-4 text-sm font-medium text-amber-100 hover:bg-amber-500/30"
          >
            <span>Set Reminder</span>
          </button>

          <button
            type="button"
            onClick={() => submitDemoCommand('What time is it?')}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-medium text-white hover:bg-white/20"
          >
            <HelpCircle className="h-4 w-4" />
            <span>Ask Question</span>
          </button>

          <button
            type="button"
            onClick={() => setPlanMyDayOpen(true)}
            className="inline-flex min-h-[48px] items-center gap-1.5 rounded-xl border border-white/20 bg-cyan-500/20 px-4 text-sm font-medium text-cyan-100 hover:bg-cyan-500/30"
          >
            <Calendar className="h-4 w-4" />
            <span>Plan My Day</span>
          </button>
        </div>
      </div>
    </div>
  );
};
