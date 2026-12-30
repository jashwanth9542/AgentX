import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, Globe, SlidersHorizontal, Zap } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { LiveWorldPreset } from '../../types/agentx';

const WORLD_OPTIONS: { id: LiveWorldPreset; label: string; hint: string }[] = [
  { id: 'auto', label: 'Dynamic Personality', hint: 'Matches active mode' },
  { id: 'cosmic', label: 'Cosmic Galaxy', hint: 'Nebula & energy portal' },
  { id: 'aurora', label: 'Aurora', hint: 'Calm waves & horizon' },
  { id: 'dream', label: 'Dream World', hint: 'Pastel clouds & stars' },
  { id: 'minimal', label: 'Minimal Dark', hint: 'Ultra-clean focus' },
];

export const WorldCustomizer: React.FC = () => {
  const {
    theme,
    worldPreset,
    setWorldPreset,
    effectsIntensity,
    setEffectsIntensity,
    lowPerformanceMode,
    setLowPerformanceMode,
  } = useAgentX();

  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label="Customize Dynamic World"
        className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:text-white"
      >
        <Globe className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
        <span className="hidden sm:inline">Worlds</span>
        <SlidersHorizontal className="h-3 w-3 text-slate-400" />
      </button>

      <AnimatePresence>
        {open && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              transition={{ duration: 0.18 }}
              className="glass-panel absolute top-11 right-0 z-40 w-72 space-y-4 rounded-2xl p-4 text-left"
            >
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-white">Dynamic World</p>
                <div className="space-y-1">
                  {WORLD_OPTIONS.map((opt) => {
                    const active = opt.id === worldPreset;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setWorldPreset(opt.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left text-xs transition-colors ${
                          active
                            ? 'bg-white/12 text-white'
                            : 'text-slate-300 hover:bg-white/[0.06]'
                        }`}
                      >
                        <div>
                          <div className="font-medium">{opt.label}</div>
                          <div className="text-[10px] text-slate-400">{opt.hint}</div>
                        </div>
                        {active && (
                          <Check
                            className="h-3.5 w-3.5"
                            style={{ color: theme.secondaryHex }}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Effects Intensity */}
              <div className="space-y-1.5 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300">Effects Intensity</span>
                  <span className="font-mono-tech text-[11px] text-slate-400">
                    {Math.round(effectsIntensity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.25}
                  max={1}
                  step={0.05}
                  value={effectsIntensity}
                  onChange={(e) => setEffectsIntensity(parseFloat(e.target.value))}
                  aria-label="Effects intensity"
                  className="h-1.5 w-full cursor-pointer accent-cyan-400"
                />
              </div>

              {/* Low-Performance Mode */}
              <div className="flex items-center justify-between border-t border-white/10 pt-3">
                <div className="flex items-center gap-2">
                  <Zap className="h-3.5 w-3.5 text-amber-300" />
                  <div>
                    <p className="text-xs font-medium text-slate-200">
                      Low-Performance Mode
                    </p>
                    <p className="text-[10px] text-slate-400">
                      Lighter blurs &amp; fewer particles
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={lowPerformanceMode}
                  onClick={() => setLowPerformanceMode(!lowPerformanceMode)}
                  className={`relative h-5 w-9 rounded-full transition-colors ${
                    lowPerformanceMode ? 'bg-cyan-500' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`block h-4 w-4 translate-y-0.5 rounded-full bg-white transition-transform ${
                      lowPerformanceMode ? 'translate-x-4' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
