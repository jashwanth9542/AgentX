import React from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Check, Sparkles } from 'lucide-react';
import { LOCALE_LABELS, type SpeechLocale } from '../../types/commands';
import type { ChameleonColorMode } from '../../types/agentx';
import { NAV_ITEMS } from '../../config/mockData';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAgentX } from '../../state/AgentXContext';
import { StudentAutopilotView } from '../autopilot/StudentAutopilotView';
import { MemoryWorkspaceView } from './MemoryWorkspaceView';
import { ProfileSettingsSection } from './ProfileSettingsSection';
import { MissionControlView } from '../mission/MissionControlView';

export const SecondarySectionView: React.FC = () => {
  const {
    activeNav,
    setActiveNav,
    theme,
    personalityMode,
    setPersonalityMode,
    homepageStyle,
    setHomepageStyle,
    chameleonSettings,
    updateChameleonSettings,
    easyModeSettings,
    updateEasyModeSettings,
    speechLocale,
    setSpeechLocale,
    commandHistory,
  } = useAgentX();

  const currentItem = NAV_ITEMS.find((n) => n.id === activeNav);

  return (
    <motion.div
      key={activeNav}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24 }}
      className="flex h-full flex-col justify-between overflow-y-auto p-5 sm:p-8"
    >
      <div
        className={`mx-auto w-full space-y-6 ${
          activeNav === 'agent-workspace' || activeNav === 'student-autopilot'
            ? 'max-w-5xl'
            : 'max-w-2xl'
        }`}
      >
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setActiveNav('command-center')}
            className="glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Command Center</span>
          </button>

          <span className="font-mono-tech rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[10px] text-slate-300 uppercase">
            Demo Mode · Phase 1 Preview
          </span>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" style={{ color: theme.accentHex }} />
            <span className="text-xs font-medium tracking-wider text-slate-400 uppercase">
              AgentX OS Module
            </span>
          </div>
          <h1 className="font-display text-2xl font-semibold text-white sm:text-3xl">
            {currentItem?.label}
          </h1>
          <p className="text-sm text-slate-400">{currentItem?.description}</p>
        </div>

        {activeNav === 'memory' && <MemoryWorkspaceView />}

        {activeNav === 'student-autopilot' && <StudentAutopilotView />}

        {activeNav === 'agent-workspace' && <MissionControlView />}

        {activeNav === 'settings' && (
          <div className="space-y-6">
            {/* Homepage Style Setting */}
            <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div>
                <h2 className="text-sm font-medium text-white">Homepage Experience</h2>
                <p className="text-xs text-slate-400">
                  Choose between the interactive 2.5D Virtual Room or Classic Command Center.
                </p>
              </div>
              <div className="glass-pill flex rounded-full p-1 text-xs">
                <button
                  type="button"
                  onClick={() => setHomepageStyle('virtual-world')}
                  className={`rounded-full px-3 py-1 font-medium ${
                    homepageStyle === 'virtual-world'
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Virtual World
                </button>
                <button
                  type="button"
                  onClick={() => setHomepageStyle('classic')}
                  className={`rounded-full px-3 py-1 font-medium ${
                    homepageStyle === 'classic'
                      ? 'bg-white/15 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Classic
                </button>
              </div>
            </div>

            {/* Easy Mode & Voice Language */}
            <div className="glass-panel space-y-3 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium text-white">
                    Easy Mode (Accessibility)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Larger touch targets, slower speech, and 1-tap quick actions.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={easyModeSettings.enabled}
                  onClick={() =>
                    updateEasyModeSettings({ enabled: !easyModeSettings.enabled })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    easyModeSettings.enabled
                      ? 'bg-emerald-500/30 text-emerald-200'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {easyModeSettings.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
                <span className="text-xs text-slate-300">Voice &amp; Speech Language</span>
                <select
                  value={speechLocale}
                  onChange={(e) => setSpeechLocale(e.target.value as SpeechLocale)}
                  aria-label="Voice and speech language"
                  className="rounded-xl border border-white/10 bg-slate-900 px-3 py-1.5 text-xs text-white focus:outline-none"
                >
                  {(Object.keys(LOCALE_LABELS) as SpeechLocale[]).map((loc) => (
                    <option key={loc} value={loc}>
                      {LOCALE_LABELS[loc]}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Chameleon Mode Customization */}
            <div className="glass-panel space-y-4 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-medium text-white">Chameleon Mode</h2>
                  <p className="text-xs text-slate-400">
                    Dynamic robot colours reacting to movement speed, drags, and mood.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={chameleonSettings.enabled}
                  onClick={() =>
                    updateChameleonSettings({ enabled: !chameleonSettings.enabled })
                  }
                  className={`rounded-full px-3 py-1 text-xs font-medium ${
                    chameleonSettings.enabled
                      ? 'bg-violet-500/30 text-violet-200'
                      : 'bg-white/10 text-slate-400'
                  }`}
                >
                  {chameleonSettings.enabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              {chameleonSettings.enabled && (
                <div className="space-y-3 border-t border-white/10 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-slate-300">Colour Behaviour</span>
                    <div className="glass-pill flex rounded-full p-0.5 text-xs">
                      {(
                        [
                          { id: 'auto', label: 'Automatic' },
                          { id: 'fixed', label: 'Fixed' },
                          { id: 'rainbow', label: 'Rainbow' },
                        ] as { id: ChameleonColorMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() =>
                            updateChameleonSettings({ colorMode: m.id })
                          }
                          className={`rounded-full px-3 py-1 ${
                            chameleonSettings.colorMode === m.id
                              ? 'bg-white/15 font-medium text-white'
                              : 'text-slate-400 hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {chameleonSettings.colorMode === 'fixed' && (
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-slate-300">Custom Colour</span>
                      <input
                        type="color"
                        value={chameleonSettings.fixedColorHex}
                        onChange={(e) =>
                          updateChameleonSettings({ fixedColorHex: e.target.value })
                        }
                        aria-label="Fixed custom colour"
                        className="h-7 w-12 cursor-pointer rounded border border-white/15 bg-transparent"
                      />
                    </div>
                  )}

                  <label className="block space-y-1 text-xs">
                    <div className="flex justify-between text-slate-300">
                      <span>Glow Intensity</span>
                      <span className="font-mono-tech text-slate-400">
                        {Math.round(chameleonSettings.glowIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.25}
                      max={1}
                      step={0.05}
                      value={chameleonSettings.glowIntensity}
                      onChange={(e) =>
                        updateChameleonSettings({
                          glowIntensity: parseFloat(e.target.value),
                        })
                      }
                      className="w-full accent-violet-400"
                    />
                  </label>

                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-300">Movement Trails</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateChameleonSettings({
                          trailsEnabled: !chameleonSettings.trailsEnabled,
                        })
                      }
                      className={`rounded-full px-3 py-1 text-xs ${
                        chameleonSettings.trailsEnabled
                          ? 'bg-cyan-500/25 text-cyan-200'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {chameleonSettings.trailsEnabled ? 'On' : 'Off'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <ProfileSettingsSection />

            <div className="space-y-4">
              <h2 className="text-sm font-medium text-slate-200">
                Personality &amp; Theme Engine
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {PERSONALITY_MODE_ORDER.map((modeId) => {
                  const m = PERSONALITY_THEMES[modeId];
                  const selected = modeId === personalityMode;
                  return (
                    <button
                      key={modeId}
                      type="button"
                      onClick={() => setPersonalityMode(modeId)}
                      className={`glass-panel flex flex-col items-start gap-2 rounded-2xl p-4 text-left transition-all ${
                        selected ? 'accent-glow-border' : 'hover:border-white/20'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between">
                        <span className="flex items-center gap-2 text-sm font-semibold text-white">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: m.accentHex }}
                          />
                          {m.name}
                        </span>
                        {selected && (
                          <Check
                            className="h-4 w-4"
                            style={{ color: m.secondaryHex }}
                          />
                        )}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-400">
                        {m.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {activeNav === 'task-history' && (
          <div className="glass-panel space-y-3 rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-medium text-slate-200">
                Demo Command History
              </h2>
              <span className="font-mono-tech text-[11px] text-slate-500">
                {commandHistory.length} recorded
              </span>
            </div>

            {commandHistory.length === 0 ? (
              <p className="text-xs text-slate-400">
                No demo commands sent yet. Try a quick action or type a command in the
                Command Center.
              </p>
            ) : (
              <div className="space-y-2.5">
                {commandHistory.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-white/[0.06] bg-white/[0.02] p-3"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="uppercase">{item.mode} mode</span>
                      <span className="font-mono-tech">{item.timestamp}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-100">{item.command}</p>
                    <p className="mt-1 text-[11px] text-slate-500">{item.note}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeNav !== 'settings' &&
          activeNav !== 'task-history' &&
          activeNav !== 'memory' &&
          activeNav !== 'student-autopilot' &&
          activeNav !== 'agent-workspace' && (
          <div className="glass-panel space-y-3 rounded-2xl p-5">
            <h2 className="text-sm font-medium text-white">
              Phase 1 Design Foundation Placeholder
            </h2>
            <p className="text-xs leading-relaxed text-slate-400">
              This module is wired into AgentX navigation and dynamic theming. Live
              autonomous execution, Gemini reasoning, and FastAPI persistence will be
              connected in Phase 2 without altering the core layout.
            </p>
          </div>
        )}
      </div>
    </motion.div>
  );
};
