import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useAgentX } from '../../state/AgentXContext';

interface Particle {
  id: number;
  x: string;
  y: string;
  size: number;
  duration: number;
  delay: number;
  opacity: number;
}

export const AmbientBackground: React.FC = () => {
  const { theme, companionMood } = useAgentX();
  const prefersReducedMotion = useReducedMotion();

  const isSleeping = companionMood === 'sleeping';
  const isEnergized =
    companionMood === 'thinking' ||
    companionMood === 'executing' ||
    companionMood === 'speaking';

  const particles = useMemo<Particle[]>(
    () => [
      { id: 1, x: '14%', y: '20%', size: 2.2, duration: 9, delay: 0, opacity: 0.4 },
      { id: 2, x: '28%', y: '72%', size: 2, duration: 12, delay: 1.5, opacity: 0.32 },
      { id: 3, x: '44%', y: '20%', size: 2.6, duration: 10, delay: 0.8, opacity: 0.36 },
      { id: 4, x: '70%', y: '18%', size: 2, duration: 11, delay: 2.2, opacity: 0.35 },
      { id: 5, x: '78%', y: '68%', size: 2.4, duration: 13, delay: 0.4, opacity: 0.4 },
      { id: 6, x: '86%', y: '34%', size: 2, duration: 9.5, delay: 1.8, opacity: 0.28 },
      { id: 7, x: '54%', y: '82%', size: 2.2, duration: 14, delay: 1.1, opacity: 0.32 },
      { id: 8, x: '20%', y: '48%', size: 1.8, duration: 11, delay: 2.6, opacity: 0.26 },
    ],
    []
  );

  return (
    <div className="pointer-events-none fixed inset-0 overflow-hidden bg-[#04060d]">
      {/* Deep midnight navy base radial vignette */}
      <div
        className="absolute inset-0 transition-opacity duration-700"
        style={{
          background:
            'radial-gradient(circle at 50% 38%, #0b1124 0%, #050814 58%, #03040a 100%)',
        }}
      />

      {/* Animated Aurora Ribbon 1 */}
      <motion.div
        animate={
          prefersReducedMotion
            ? { opacity: isSleeping ? 0.14 : 0.32 }
            : {
                x: [-30, 35, -30],
                y: [-15, 20, -15],
                scale: [1, 1.09, 1],
                opacity: isSleeping ? 0.14 : isEnergized ? [0.38, 0.54, 0.38] : [0.28, 0.42, 0.28],
              }
        }
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -top-40 left-1/2 h-[560px] w-[760px] -translate-x-1/2 rounded-full blur-[140px]"
        style={{
          background: `radial-gradient(ellipse at center, rgba(${theme.accentRgb}, 0.44) 0%, rgba(${theme.secondaryRgb}, 0.16) 45%, transparent 72%)`,
        }}
      />

      {/* Animated Aurora Ribbon 2 (Volumetric counter-glow) */}
      <motion.div
        animate={
          prefersReducedMotion
            ? { opacity: isSleeping ? 0.1 : 0.24 }
            : {
                x: [25, -30, 25],
                scale: [1.05, 0.96, 1.05],
                opacity: isSleeping ? 0.1 : [0.2, 0.34, 0.2],
              }
        }
        transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
        className="absolute -bottom-44 right-1/4 h-[480px] w-[620px] rounded-full blur-[145px]"
        style={{
          background: `radial-gradient(ellipse at center, rgba(${theme.secondaryRgb}, 0.34) 0%, rgba(${theme.accentRgb}, 0.1) 50%, transparent 74%)`,
        }}
      />

      {/* Soft Volumetric Overhead Spotlight Cone */}
      <div
        className="absolute top-0 left-1/2 h-[65vh] w-[620px] -translate-x-1/2 opacity-35 transition-all duration-700"
        style={{
          background: `conic-gradient(from 180deg at 50% 0%, transparent 145deg, rgba(${theme.accentRgb}, 0.14) 172deg, rgba(${theme.secondaryRgb}, 0.14) 188deg, transparent 215deg)`,
          filter: 'blur(42px)',
        }}
      />

      {/* Subtle architectural grid */}
      <div
        className="absolute inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
          backgroundSize: '64px 64px',
          maskImage: 'radial-gradient(circle at 50% 45%, black 22%, transparent 76%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 45%, black 22%, transparent 76%)',
        }}
      />

      {/* Subtle floating ambient particles */}
      {!prefersReducedMotion &&
        particles.map((p) => (
          <motion.span
            key={p.id}
            className="absolute rounded-full"
            style={{
              left: p.x,
              top: p.y,
              width: p.size,
              height: p.size,
              backgroundColor: p.id % 2 === 0 ? theme.secondaryHex : theme.accentHex,
              boxShadow: `0 0 10px ${p.id % 2 === 0 ? theme.secondaryHex : theme.accentHex}`,
              opacity: isSleeping ? p.opacity * 0.35 : p.opacity,
            }}
            animate={{
              y: [0, -16, 0],
              x: [0, 6, -4, 0],
              opacity: isSleeping
                ? p.opacity * 0.35
                : [p.opacity * 0.55, p.opacity, p.opacity * 0.55],
            }}
            transition={{
              duration: p.duration,
              delay: p.delay,
              repeat: Infinity,
              ease: 'easeInOut',
            }}
          />
        ))}
    </div>
  );
};
