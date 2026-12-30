import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { AgentXLogo } from './AgentXLogo';

const INTRO_SESSION_KEY = 'agentx_intro_played';

export const CinematicIntro: React.FC = () => {
  const prefersReducedMotion = useReducedMotion();
  const [visible, setVisible] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    try {
      return !window.sessionStorage.getItem(INTRO_SESSION_KEY);
    } catch {
      return false;
    }
  });

  const dismiss = () => {
    setVisible(false);
    try {
      window.sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  };

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(() => {
      dismiss();
    }, prefersReducedMotion ? 10 : 1750);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [visible, prefersReducedMotion]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.45, ease: 'easeOut' }}
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#05070e]"
        >
          {/* Subtle room illumination pulse */}
          <motion.div
            initial={{ opacity: 0.15, scale: 0.9 }}
            animate={{ opacity: 0.45, scale: 1.05 }}
            transition={{ duration: 1.3, ease: 'easeOut' }}
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-cyan-500/20 blur-3xl"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.55, ease: 'easeOut' }}
            className="relative flex flex-col items-center text-center"
          >
            <AgentXLogo size="lg" />
            <p className="mt-3 text-xs tracking-[0.22em] text-slate-400 uppercase">
              Your Friend. Your Intelligence.
            </p>
          </motion.div>

          <button
            type="button"
            onClick={dismiss}
            className="fixed right-6 bottom-6 rounded-full border border-white/15 bg-white/[0.06] px-4 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:bg-white/15 hover:text-white"
          >
            Skip Intro
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
