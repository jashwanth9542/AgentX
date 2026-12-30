import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { LogOut, Sparkles } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import { AmbientRings } from '../ambient/AmbientRings';
import { CompanionRobot } from '../companion/CompanionRobot';
import { HolographicPlatform } from './HolographicPlatform';
import { LiveCaptions } from './LiveCaptions';
import { LiveControlDock } from './LiveControlDock';
import { LiveMediaPreview } from './LiveMediaPreview';
import { WorldCustomizer } from './WorldCustomizer';

export const AgentXLiveView: React.FC = () => {
  const { theme, companionMood, exitLiveMode, voice, isTabHidden } = useAgentX();
  const prefersReducedMotion = useReducedMotion();

  const isListening = companionMood === 'listening' || voice.isListening;
  const paused = Boolean(prefersReducedMotion || isTabHidden);

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.985 }}
      transition={{ duration: 0.35, ease: 'easeOut' }}
      className="relative z-20 flex h-full w-full flex-col items-center justify-between overflow-y-auto px-4 py-3.5 sm:px-8 sm:py-5"
    >
      {/* Top Minimal Live Header */}
      <div className="relative z-30 flex w-full max-w-5xl items-center justify-between gap-2">
        <div className="glass-pill flex items-center gap-2.5 rounded-full px-3.5 py-1.5">
          <Sparkles className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
          <span className="font-display text-xs font-semibold tracking-wide text-white">
            AgentX Live
          </span>
          <span className="hidden text-[11px] text-slate-300 sm:inline">
            · {theme.name}
          </span>
          <span className="font-mono-tech rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300 uppercase">
            Demo Mode
          </span>
        </div>

        <div className="flex items-center gap-2">
          <WorldCustomizer />

          <button
            type="button"
            onClick={exitLiveMode}
            className="glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit Live</span>
            <span className="font-mono-tech hidden rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-400 sm:inline">
              ESC
            </span>
          </button>
        </div>
      </div>

      {/* Center Hero Companion + Circular Holographic Platform */}
      <div className="relative z-20 my-auto flex shrink-0 flex-col items-center justify-center">
        <div className="relative flex h-[270px] w-[270px] items-center justify-center sm:h-[330px] sm:w-[330px] 2xl:h-[420px] 2xl:w-[420px]">
          <AmbientRings variant="hero" />
          <CompanionRobot variant="hero" />
        </div>

        <HolographicPlatform />

        {/* Reactive Microphone Waveform when Listening */}
        {isListening && !paused && (
          <div className="mt-2 flex items-center justify-center gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
              <motion.span
                key={bar}
                className="w-1 rounded-full bg-cyan-400"
                animate={{ height: [6, bar % 2 === 0 ? 22 : 14, 6] }}
                transition={{
                  duration: 0.55,
                  delay: bar * 0.08,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              />
            ))}
          </div>
        )}
      </div>

      {/* Bottom Captions + Floating Control Dock */}
      <div className="relative z-30 flex w-full flex-col items-center gap-4">
        <LiveCaptions />
        <LiveControlDock />
      </div>

      {/* Floating Camera / Screen Share PiP */}
      <LiveMediaPreview />
    </motion.div>
  );
};
