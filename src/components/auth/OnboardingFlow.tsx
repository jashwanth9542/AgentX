import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAgentX } from '../../state/AgentXContext';
import type {
  PersonalityModeId,
  PreferredLanguage,
  UserType,
} from '../../types/agentx';
import { LANGUAGE_TO_LOCALE } from '../../types/commands';
import { CompanionRobot } from '../companion/CompanionRobot';

interface OnboardingFlowProps {
  isGuest: boolean;
  onComplete: () => void;
}

const USER_TYPES: Array<{ id: UserType; label: string; desc: string }> = [
  { id: 'student', label: 'Student', desc: 'Study plans, deadlines, and notes' },
  { id: 'professional', label: 'Working Professional', desc: 'Daily schedule, tasks, and focus' },
  { id: 'parent', label: 'Parent', desc: 'Family reminders, safety, and health' },
  { id: 'senior', label: 'Senior Citizen', desc: 'Easy Mode, MediLens, and Scam Guard' },
  { id: 'entrepreneur', label: 'Entrepreneur', desc: 'Planning, research, and execution' },
  { id: 'other', label: 'Other', desc: 'Flexible everyday companion' },
];

const PERSONALITY_CARDS: Array<{
  id: PersonalityModeId;
  title: string;
  desc: string;
}> = [
  { id: 'mava', title: 'Mava', desc: 'Friendly and energetic.' },
  { id: 'bestie', title: 'Bestie', desc: 'Warm and cheerful.' },
  { id: 'study', title: 'Study', desc: 'Patient and supportive.' },
  { id: 'professional', title: 'Professional', desc: 'Clear and efficient.' },
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  isGuest,
  onComplete,
}) => {
  const {
    studentProfile,
    updateStudentProfile,
    personalityMode,
    setPersonalityMode,
    setSpeechLocale,
    voicePreferences,
    updateVoicePreferences,
    easyModeSettings,
    updateEasyModeSettings,
    setLowPerformanceMode,
    lowPerformanceMode,
    autoListenOnOpen,
    setAutoListenOnOpen,
    setCompanionMood,
    voice,
    theme,
  } = useAgentX();

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [nickname, setNickname] = useState(studentProfile.nickname || studentProfile.name || '');
  const [userType, setUserType] = useState<UserType>(studentProfile.userType || 'student');
  const [language, setLanguage] = useState<PreferredLanguage>(
    studentProfile.preferredLanguage || 'en'
  );

  const finishOnboarding = () => {
    updateStudentProfile({
      nickname: nickname.trim() || studentProfile.name || 'Friend',
      userType,
      preferredLanguage: language,
      defaultPersonality: personalityMode,
      onboardingCompleted: true,
    });
    setSpeechLocale(LANGUAGE_TO_LOCALE[language]);
    setCompanionMood('happy');
    onComplete();
  };

  const skipOnboarding = () => {
    updateStudentProfile({ onboardingCompleted: true });
    onComplete();
  };

  const stepTitles: Record<1 | 2 | 3 | 4 | 5, string> = {
    1: 'Hey! What should I call you?',
    2: 'Tell me a little about yourself.',
    3: 'Which language are you comfortable with?',
    4: 'How would you like me to interact with you?',
    5: 'Voice & accessibility preferences',
  };

  return (
    <div className="relative flex min-h-screen w-full items-center justify-center overflow-y-auto px-4 py-8">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-cover bg-center opacity-35"
        style={{ backgroundImage: "url('/studio-bg-cozy.jpg')" }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 bg-gradient-to-br from-[#0a0d1a]/92 via-[#110e24]/92 to-[#090d1a]/95"
      />

      <div className="relative z-10 w-full max-w-3xl rounded-3xl border border-white/15 bg-[#0c1122]/90 p-6 shadow-2xl backdrop-blur-xl sm:p-8">
        {/* Progress Header */}
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <Sparkles className="h-4 w-4" style={{ color: theme.secondaryHex }} />
            <span>Step {step} of 5</span>
            {isGuest && (
              <span className="rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] text-teal-200">
                Guest Mode
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={skipOnboarding}
            className="text-xs font-medium text-slate-400 hover:text-white"
          >
            Skip onboarding
          </button>
        </div>

        <div className="mb-6 flex gap-1.5">
          {[1, 2, 3, 4, 5].map((s) => (
            <div
              key={s}
              className="h-1.5 flex-1 rounded-full transition-all"
              style={{
                backgroundColor:
                  s <= step ? theme.secondaryHex : 'rgba(255,255,255,0.1)',
              }}
            />
          ))}
        </div>

        {/* Robot + Prompt */}
        <div className="mb-6 flex flex-col items-center gap-4 text-center sm:flex-row sm:text-left">
          <div className="relative flex h-28 w-28 shrink-0 items-center justify-center">
            <CompanionRobot />
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold text-white">
              {stepTitles[step]}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              Takes under a minute — you can change anything later in Settings.
            </p>
          </div>
        </div>

        {/* Step Content */}
        <AnimatePresence mode="wait">
          <motion.div
            key={step}
            initial={{ opacity: 0, x: 10 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -10 }}
            transition={{ duration: 0.18 }}
            className="min-h-[190px]"
          >
            {step === 1 && (
              <div className="space-y-3">
                <label className="block space-y-1.5 text-xs">
                  <span className="text-slate-300">Preferred name or nickname</span>
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="e.g., Ravi"
                    autoFocus
                    className="w-full rounded-2xl border border-white/15 bg-black/35 px-4 py-3 text-base text-white placeholder-slate-500 focus:border-cyan-400/60 focus:outline-none"
                  />
                </label>
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {USER_TYPES.map((item) => {
                  const active = userType === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setUserType(item.id)}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="text-sm font-semibold">{item.label}</div>
                      <div className="mt-0.5 text-xs text-slate-400">{item.desc}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(
                  [
                    { id: 'en', label: 'English', sub: 'Indian English' },
                    { id: 'te', label: 'తెలుగు', sub: 'Telugu' },
                    { id: 'hi', label: 'हिन्दी', sub: 'Hindi' },
                  ] as const
                ).map((opt) => {
                  const active = language === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setLanguage(opt.id);
                        setSpeechLocale(LANGUAGE_TO_LOCALE[opt.id]);
                      }}
                      className={`rounded-2xl border p-4 text-center transition ${
                        active
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                    >
                      <div className="text-lg font-bold">{opt.label}</div>
                      <div className="mt-0.5 text-xs text-slate-400">{opt.sub}</div>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 4 && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {PERSONALITY_MODE_ORDER.map((modeId) => {
                  const card = PERSONALITY_CARDS.find((c) => c.id === modeId)!;
                  const pTheme = PERSONALITY_THEMES[modeId];
                  const active = personalityMode === modeId;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => {
                        setPersonalityMode(modeId);
                        setCompanionMood(modeId === 'study' ? 'focused' : 'happy');
                      }}
                      className={`rounded-2xl border p-3.5 text-left transition ${
                        active
                          ? 'border-white/50 bg-white/12 text-white'
                          : 'border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07]'
                      }`}
                      style={
                        active
                          ? { boxShadow: `0 0 20px rgba(${pTheme.accentRgb}, 0.25)` }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: pTheme.secondaryHex }}
                        />
                        <span className="text-sm font-semibold">{card.title}</span>
                      </div>
                      <p className="mt-1 text-xs text-slate-400">{card.desc}</p>
                    </button>
                  );
                })}
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-wrap items-end gap-2">
                  <label className="min-w-[200px] flex-1 space-y-1">
                    <span className="text-slate-300">Preferred voice ({LANGUAGE_TO_LOCALE[language]})</span>
                    <select
                      value={
                        voicePreferences.voiceByLocale?.[LANGUAGE_TO_LOCALE[language]] ??
                        voicePreferences.selectedVoiceURI ??
                        ''
                      }
                      onChange={(e) => {
                        const uri = e.target.value;
                        const loc = LANGUAGE_TO_LOCALE[language];
                        updateVoicePreferences({
                          selectedVoiceURI: uri,
                          voiceByLocale: {
                            ...(voicePreferences.voiceByLocale ?? {}),
                            [loc]: uri,
                          },
                        });
                      }}
                      className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
                    >
                      <option value="">Auto-select best local voice</option>
                      {voice.availableVoices.map((v) => (
                        <option key={v.voiceURI} value={v.voiceURI}>
                          {v.name} ({v.lang})
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      voice.speak(
                        `Hey ${nickname.trim() || 'there'}! Ready whenever you are.`,
                        undefined,
                        undefined,
                        { localeOverride: LANGUAGE_TO_LOCALE[language] }
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-500/25"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    Preview Voice
                  </button>
                </div>

                <label className="block space-y-1">
                  <div className="flex justify-between text-slate-300">
                    <span>Speaking speed</span>
                    <span>{(studentProfile.voiceRate ?? 0.98).toFixed(2)}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.7"
                    max="1.3"
                    step="0.02"
                    value={studentProfile.voiceRate ?? 0.98}
                    onChange={(e) =>
                      updateStudentProfile({ voiceRate: Number(e.target.value) })
                    }
                    className="w-full accent-cyan-400"
                  />
                </label>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-slate-200">
                    <input
                      type="checkbox"
                      checked={easyModeSettings.enabled}
                      onChange={(e) =>
                        updateEasyModeSettings({
                          enabled: e.target.checked,
                          slowerSpeech: e.target.checked,
                        })
                      }
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    <span>Enable Easy Mode</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-slate-200">
                    <input
                      type="checkbox"
                      checked={easyModeSettings.slowerSpeech}
                      onChange={(e) =>
                        updateEasyModeSettings({ slowerSpeech: e.target.checked })
                      }
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    <span>Slower, clearer speech</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-slate-200">
                    <input
                      type="checkbox"
                      checked={lowPerformanceMode}
                      onChange={(e) => setLowPerformanceMode(e.target.checked)}
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    <span>Reduced motion</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-slate-200">
                    <input
                      type="checkbox"
                      checked={autoListenOnOpen}
                      onChange={(e) => setAutoListenOnOpen(e.target.checked)}
                      className="h-4 w-4 rounded accent-cyan-400"
                    />
                    <span>Hands-free preference</span>
                  </label>
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Footer Controls */}
        <div className="mt-6 flex items-center justify-between border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : s))}
            disabled={step === 1}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 disabled:opacity-35"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back
          </button>

          {step < 5 ? (
            <button
              type="button"
              onClick={() => setStep((s) => (s < 5 ? ((s + 1) as 1 | 2 | 3 | 4 | 5) : s))}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finishOnboarding}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-5 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-300"
            >
              <Check className="h-4 w-4" />
              Enter AgentX
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
