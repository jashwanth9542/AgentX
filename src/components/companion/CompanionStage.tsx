import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Activity, Radio } from 'lucide-react';
import { USER_MOOD_OPTIONS } from '../../config/personalities';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAgentX } from '../../state/AgentXContext';
import { AmbientRings } from '../ambient/AmbientRings';
import { CommandInputBar } from './CommandInputBar';
import { CompanionRobot } from './CompanionRobot';
import { QuickActions } from './QuickActions';
import { ScamGuardWorkspace } from './ScamGuardWorkspace';
import { AgentXVisionWorkspace } from '../vision/AgentXVisionWorkspace';
import { DailyAssistantWorkspace } from '../room/DailyAssistantWorkspace';
import { MediLensWorkspace } from '../medilens/MediLensWorkspace';

export const CompanionStage: React.FC = () => {
  const {
    theme,
    personalityMode,
    setPersonalityMode,
    selectedMood,
    setSelectedMood,
    homepageStyle,
    setHomepageStyle,
    studentProfile,
    enterLiveMode,
    setMobileActivityOpen,
    scamGuardOpen,
    visionOpen,
    dailyAssistantOpen,
    mediLensOpen,
    lastDemoNotice,
  } = useAgentX();

  const displayName =
    studentProfile.nickname.trim() ||
    (personalityMode === 'mava'
      ? 'Mava'
      : personalityMode === 'bestie'
      ? 'Bestie'
      : 'friend');

  const secondaryPrompt =
    personalityMode === 'study'
      ? 'What are we mastering today?'
      : personalityMode === 'professional'
      ? 'What would you like to accomplish?'
      : 'What shall we do today?';

  return (
    <div className="relative flex h-full min-h-0 flex-col items-center justify-between gap-2 overflow-y-auto px-4 py-3 sm:px-8 sm:py-5">
      {/* Subtle organic spotlight behind the hero robot */}
      <div
        className="pointer-events-none absolute top-[42%] left-1/2 h-[380px] w-[480px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-40 blur-[120px] transition-all duration-700"
        style={{
          background: `radial-gradient(circle, rgba(${theme.accentRgb}, 0.28) 0%, rgba(${theme.secondaryRgb}, 0.12) 55%, transparent 78%)`,
        }}
      />

      {/* Minimal Editorial Top Bar */}
      <div className="relative z-10 flex w-full max-w-5xl shrink-0 flex-wrap items-center justify-between gap-2">
        {/* Personality Selector + Unobtrusive Demo Pill */}
        <div className="flex items-center gap-2">
          <div
            className="glass-pill flex items-center gap-1 rounded-full p-1"
            role="group"
            aria-label="Personality Mode"
          >
            {PERSONALITY_MODE_ORDER.map((modeId) => {
              const m = PERSONALITY_THEMES[modeId];
              const active = modeId === personalityMode;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setPersonalityMode(modeId)}
                  className={`relative rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="personality-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                      className="absolute inset-0 rounded-full bg-white/12"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: m.accentHex }}
                    />
                    {m.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="hidden rounded-full px-2 py-0.5 text-[10px] font-medium text-slate-500 sm:inline">
            Demo Mode
          </span>
        </div>

        {/* Right Actions: Room/Classic Toggle + AgentX Live + Expandable Activity Drawer */}
        <div className="flex items-center gap-2">
          <div
            className="glass-pill flex rounded-full p-0.5 text-[11px]"
            role="group"
            aria-label="Homepage Style"
          >
            <button
              type="button"
              onClick={() => setHomepageStyle('virtual-world')}
              className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                homepageStyle === 'virtual-world'
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setHomepageStyle('classic')}
              className={`rounded-full px-2.5 py-1 font-medium transition-colors ${
                homepageStyle === 'classic'
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Classic
            </button>
          </div>

          <motion.button
            type="button"
            onClick={enterLiveMode}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.97 }}
            className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-white/10"
          >
            <Radio className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
            <span>AgentX Live</span>
          </motion.button>

          <button
            type="button"
            onClick={() => setMobileActivityOpen(true)}
            aria-label="Open activity drawer"
            title="Activity & Telemetry"
            className="glass-pill hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-xs text-slate-300 transition-colors hover:text-white lg:inline-flex"
          >
            <Activity className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
            <span>Activity</span>
          </button>
        </div>
      </div>

      {/* Center Hero: Robot + Soft Environmental Reflection + Editorial Greeting */}
      <div className="relative z-10 my-auto flex w-full max-w-2xl shrink-0 flex-col items-center text-center">
        <div className="relative flex h-48 w-48 items-center justify-center sm:h-56 sm:w-56 2xl:h-[290px] 2xl:w-[290px]">
          <AmbientRings />
          <CompanionRobot />
        </div>

        {/* Soft Environmental Floor Reflection */}
        <div
          className="pointer-events-none -mt-4 mb-2 h-5 w-44 rounded-full blur-md transition-all duration-500 sm:w-56"
          style={{
            background: `radial-gradient(ellipse at center, rgba(${theme.secondaryRgb}, 0.25) 0%, rgba(${theme.accentRgb}, 0.12) 55%, transparent 80%)`,
          }}
        />

        <AnimatePresence mode="wait">
          <motion.div
            key={`${personalityMode}-${displayName}`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28 }}
            className="space-y-1.5"
          >
            <p className="font-display text-lg font-medium tracking-tight text-slate-300 sm:text-xl">
              Hey, {displayName}.
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-white sm:text-4xl lg:text-[42px] lg:leading-[1.12]">
              {secondaryPrompt}
            </h1>
          </motion.div>
        </AnimatePresence>

        {/* Subtle Mood Pills */}
        <div
          className="mt-3 flex flex-wrap items-center justify-center gap-1.5"
          role="group"
          aria-label="Your current mood"
        >
          {USER_MOOD_OPTIONS.map((m) => {
            const active = m.id === selectedMood;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedMood(m.id)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                  active
                    ? 'bg-white/12 font-medium text-white'
                    : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Daily Assistant / Vision / Scam Guard Split-Screen Fallback in Classic Mode */}
        {dailyAssistantOpen && (
          <div className="mt-4 w-full max-w-2xl">
            <DailyAssistantWorkspace />
          </div>
        )}
        {mediLensOpen && !dailyAssistantOpen && (
          <div className="mt-4 w-full max-w-2xl">
            <MediLensWorkspace />
          </div>
        )}
        {visionOpen && !dailyAssistantOpen && !mediLensOpen && (
          <div className="mt-4 w-full max-w-2xl">
            <AgentXVisionWorkspace />
          </div>
        )}
        {scamGuardOpen && !visionOpen && !dailyAssistantOpen && !mediLensOpen && (
          <div className="mt-4 w-full max-w-2xl">
            <ScamGuardWorkspace />
          </div>
        )}

        {/* Unobtrusive Demo Preview Notice */}
        <AnimatePresence>
          {lastDemoNotice && (
            <motion.p
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-2.5 max-w-lg text-xs text-slate-400"
            >
              {lastDemoNotice}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      {/* Bottom Conversational Dock + Friendly Quick Actions */}
      <div className="relative z-10 flex w-full shrink-0 flex-col items-center gap-3 pb-1">
        <QuickActions />
        <CommandInputBar />
      </div>
    </div>
  );
};
