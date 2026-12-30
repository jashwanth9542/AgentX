import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useAgentX } from '../../state/AgentXContext';

export const HolographicPlatform: React.FC = () => {
  const { theme, companionMood, isTabHidden } = useAgentX();
  const prefersReducedMotion = useReducedMotion();
  const paused = Boolean(prefersReducedMotion || isTabHidden);

  const isListening = companionMood === 'listening';
  const isSleeping = companionMood === 'sleeping';

  return (
    <div className="pointer-events-none relative -mt-9 flex items-center justify-center sm:-mt-11">
      {/* Soft upward volumetric light beam from the platform */}
      <div
        className="absolute -top-24 h-28 w-56 blur-2xl transition-opacity duration-500 sm:w-72"
        style={{
          opacity: isSleeping ? 0.15 : 0.48,
          background: `radial-gradient(ellipse at bottom, rgba(${theme.secondaryRgb}, 0.35) 0%, rgba(${theme.accentRgb}, 0.14) 55%, transparent 80%)`,
        }}
      />

      {/* Circular Perspective Holographic Platform */}
      <div
        className="relative flex items-center justify-center"
        style={{ transform: 'perspective(460px) rotateX(68deg)' }}
      >
        {/* Outer Glowing Ring */}
        <motion.svg
          viewBox="0 0 320 320"
          className="h-56 w-56 sm:h-72 sm:w-72"
          animate={paused ? undefined : { rotate: 360 }}
          transition={{ duration: 36, repeat: Infinity, ease: 'linear' }}
        >
          <circle
            cx="160"
            cy="160"
            r="150"
            fill="none"
            stroke={theme.accentHex}
            strokeOpacity={isSleeping ? 0.2 : 0.55}
            strokeWidth="2"
            strokeDasharray="18 12"
          />
          <circle
            cx="160"
            cy="160"
            r="128"
            fill={`rgba(${theme.accentRgb}, ${isSleeping ? 0.05 : 0.12})`}
            stroke={theme.secondaryHex}
            strokeOpacity={isSleeping ? 0.2 : 0.6}
            strokeWidth="1.5"
          />
          <circle
            cx="160"
            cy="160"
            r="96"
            fill="none"
            stroke={theme.secondaryHex}
            strokeOpacity={isSleeping ? 0.15 : 0.4}
            strokeWidth="1"
            strokeDasharray="6 10"
          />
        </motion.svg>

        {/* Center Core Disc Glow */}
        <motion.div
          animate={
            paused
              ? undefined
              : {
                  scale: isListening ? [1, 1.12, 1] : [1, 1.04, 1],
                  opacity: isSleeping ? 0.2 : [0.55, 0.85, 0.55],
                }
          }
          transition={{ duration: isListening ? 1.4 : 3.5, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute h-24 w-24 rounded-full blur-md sm:h-32 sm:w-32"
          style={{
            background: `radial-gradient(circle, rgba(${theme.secondaryRgb}, 0.55) 0%, rgba(${theme.accentRgb}, 0.25) 55%, transparent 80%)`,
          }}
        />
      </div>
    </div>
  );
};
