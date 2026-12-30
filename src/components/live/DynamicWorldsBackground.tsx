import React, { useEffect, useMemo } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import { useAgentX } from '../../state/AgentXContext';

type ResolvedWorld = 'cosmic' | 'dream' | 'study-aurora' | 'quantum' | 'minimal';

interface DynamicWorldsBackgroundProps {
  variant?: 'command-center' | 'live';
}

export const DynamicWorldsBackground: React.FC<DynamicWorldsBackgroundProps> = ({
  variant = 'live',
}) => {
  const isCommandCenter = variant === 'command-center';
  const {
    personalityMode,
    worldPreset,
    companionMood,
    effectsIntensity,
    lowPerformanceMode,
    isTabHidden,
  } = useAgentX();

  const prefersReducedMotion = useReducedMotion();
  const animationsPaused = Boolean(prefersReducedMotion || isTabHidden);

  // Subtle mouse-based parallax for cinematic depth
  const rawPx = useMotionValue(0);
  const rawPy = useMotionValue(0);
  const parallaxX = useSpring(rawPx, { stiffness: 70, damping: 24 });
  const parallaxY = useSpring(rawPy, { stiffness: 70, damping: 24 });

  useEffect(() => {
    if (animationsPaused || lowPerformanceMode) {
      rawPx.set(0);
      rawPy.set(0);
      return;
    }

    const handleMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      rawPx.set(nx * -18);
      rawPy.set(ny * -14);
    };

    window.addEventListener('pointermove', handleMove, { passive: true });
    return () => window.removeEventListener('pointermove', handleMove);
  }, [animationsPaused, lowPerformanceMode, rawPx, rawPy]);

  const resolvedWorld: ResolvedWorld = useMemo(() => {
    if (worldPreset === 'cosmic') return 'cosmic';
    if (worldPreset === 'dream') return 'dream';
    if (worldPreset === 'aurora') return 'study-aurora';
    if (worldPreset === 'minimal') return 'minimal';

    // Dynamic personality environment
    switch (personalityMode) {
      case 'mava':
        return 'cosmic';
      case 'bestie':
        return 'dream';
      case 'study':
        return 'study-aurora';
      case 'professional':
        return 'quantum';
      default:
        return 'cosmic';
    }
  }, [personalityMode, worldPreset]);

  const isSleeping = companionMood === 'sleeping';
  const isListening = companionMood === 'listening';
  const isThinking = companionMood === 'thinking';
  const isSpeaking = companionMood === 'speaking';
  const isExecuting = companionMood === 'executing';
  const isSuccess = companionMood === 'success';

  const baseIntensity = lowPerformanceMode ? Math.min(effectsIntensity, 0.45) : effectsIntensity;
  const intensity = isCommandCenter ? baseIntensity * 0.64 : baseIntensity;

  const stars = useMemo(
    () => [
      { id: 1, x: '8%', y: '16%', size: 2.5, delay: 0 },
      { id: 2, x: '18%', y: '68%', size: 2, delay: 0.9 },
      { id: 3, x: '26%', y: '28%', size: 3, delay: 1.4 },
      { id: 4, x: '38%', y: '82%', size: 2, delay: 0.4 },
      { id: 5, x: '62%', y: '18%', size: 2.8, delay: 1.1 },
      { id: 6, x: '74%', y: '74%', size: 2.2, delay: 1.8 },
      { id: 7, x: '84%', y: '26%', size: 3, delay: 0.6 },
      { id: 8, x: '90%', y: '60%', size: 2, delay: 2.1 },
      { id: 9, x: '48%', y: '12%', size: 2.4, delay: 1.3 },
      { id: 10, x: '12%', y: '44%', size: 2.2, delay: 2.4 },
      { id: 11, x: '80%', y: '46%', size: 2.4, delay: 0.7 },
      { id: 12, x: '56%', y: '86%', size: 2, delay: 1.6 },
    ],
    []
  );

  const celebrationParticles = useMemo(
    () => [
      { id: 1, x: '40%', delay: 0 },
      { id: 2, x: '46%', delay: 0.15 },
      { id: 3, x: '50%', delay: 0.08 },
      { id: 4, x: '55%', delay: 0.22 },
      { id: 5, x: '61%', delay: 0.12 },
    ],
    []
  );

  // Base full-screen sky gradient per world
  const baseBackdrop =
    resolvedWorld === 'cosmic'
      ? 'radial-gradient(circle at 50% 40%, #160d36 0%, #090c24 48%, #03040c 100%)'
      : resolvedWorld === 'dream'
      ? 'radial-gradient(circle at 50% 38%, #28102e 0%, #140a24 50%, #06040e 100%)'
      : resolvedWorld === 'study-aurora'
      ? 'radial-gradient(circle at 50% 42%, #08233a 0%, #051124 52%, #02050d 100%)'
      : resolvedWorld === 'quantum'
      ? 'radial-gradient(circle at 50% 40%, #09241e 0%, #071116 52%, #030608 100%)'
      : 'radial-gradient(circle at 50% 45%, #0c111d 0%, #04060d 100%)';

  return (
    <div
      className="pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-1000"
      style={{ opacity: isSleeping ? 0.45 : 1 }}
    >
      {/* Layer 1: Full-screen World Sky Backdrop */}
      <div
        className="absolute inset-0 transition-all duration-1000"
        style={{ background: baseBackdrop }}
      />

      {/* Layer 2: Parallax Depth Container */}
      <motion.div
        className="absolute -inset-8"
        style={{ x: parallaxX, y: parallaxY, opacity: intensity }}
      >
        {/* === WORLD 1: COSMIC ENERGY (Mava Mode / Cosmic Galaxy) === */}
        {resolvedWorld === 'cosmic' && (
          <>
            {/* Large Animated Nebula Clouds */}
            <motion.div
              animate={
                animationsPaused
                  ? undefined
                  : { scale: [1, 1.1, 1], x: [-25, 30, -25], y: [-10, 18, -10] }
              }
              transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute -top-24 left-1/4 h-[520px] w-[680px] rounded-full ${
                lowPerformanceMode ? 'blur-[90px]' : 'blur-[140px]'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(139,92,246,0.48) 0%, rgba(59,130,246,0.22) 50%, transparent 74%)',
              }}
            />
            <motion.div
              animate={
                animationsPaused
                  ? undefined
                  : { scale: [1.06, 0.95, 1.06], x: [30, -25, 30] }
              }
              transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute right-1/5 -bottom-24 h-[460px] w-[640px] rounded-full ${
                lowPerformanceMode ? 'blur-[90px]' : 'blur-[140px]'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(34,211,238,0.38) 0%, rgba(124,58,237,0.18) 52%, transparent 75%)',
              }}
            />

            {/* Flowing Aurora Ribbon */}
            <motion.div
              animate={
                animationsPaused
                  ? undefined
                  : { skewX: [-8, 8, -8], opacity: [0.3, 0.55, 0.3] }
              }
              transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute top-1/4 left-0 h-44 w-full -rotate-6 blur-3xl"
              style={{
                background:
                  'linear-gradient(90deg, transparent 0%, rgba(139,92,246,0.32) 30%, rgba(34,211,238,0.34) 65%, transparent 100%)',
              }}
            />

            {/* Futuristic Holographic Energy Portal Behind Robot (Live Mode only) */}
            {!isCommandCenter && (
              <motion.div
                animate={
                  animationsPaused ? undefined : { rotate: 360 }
                }
                transition={{ duration: 48, repeat: Infinity, ease: 'linear' }}
                className="absolute top-1/2 left-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-violet-400/20 sm:h-[540px] sm:w-[540px]"
                style={{
                  boxShadow:
                    '0 0 80px rgba(139,92,246,0.18), inset 0 0 80px rgba(34,211,238,0.12)',
                  borderStyle: 'dashed',
                }}
              />
            )}
          </>
        )}

        {/* === WORLD 2: DREAM WORLD (Bestie Mode) === */}
        {resolvedWorld === 'dream' && (
          <>
            {/* Soft Animated Pastel Clouds */}
            <motion.div
              animate={
                animationsPaused
                  ? undefined
                  : { x: [-30, 35, -30], scale: [1, 1.08, 1] }
              }
              transition={{ duration: 16, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute -top-20 left-1/5 h-[480px] w-[660px] rounded-full ${
                lowPerformanceMode ? 'blur-[85px]' : 'blur-[135px]'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(236,72,153,0.44) 0%, rgba(192,132,252,0.22) 52%, transparent 74%)',
              }}
            />
            <motion.div
              animate={
                animationsPaused
                  ? undefined
                  : { x: [28, -28, 28], y: [10, -15, 10] }
              }
              transition={{ duration: 20, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute right-1/6 -bottom-24 h-[440px] w-[600px] rounded-full ${
                lowPerformanceMode ? 'blur-[85px]' : 'blur-[135px]'
              }`}
              style={{
                background:
                  'radial-gradient(circle, rgba(244,114,182,0.36) 0%, rgba(168,85,247,0.22) 50%, transparent 74%)',
              }}
            />
            {/* Warm Horizon Cloud Band */}
            <div
              className="absolute bottom-12 left-0 h-52 w-full blur-3xl"
              style={{
                background:
                  'linear-gradient(90deg, transparent 5%, rgba(244,114,182,0.2) 35%, rgba(192,132,252,0.24) 65%, transparent 95%)',
              }}
            />
          </>
        )}

        {/* === WORLD 3: FOCUS UNIVERSE (Study Mode / Aurora) === */}
        {resolvedWorld === 'study-aurora' && (
          <>
            {/* Peaceful Horizon Lighting */}
            <motion.div
              animate={
                animationsPaused ? undefined : { opacity: [0.35, 0.55, 0.35] }
              }
              transition={{ duration: 12, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute -top-24 left-1/2 h-[460px] w-[780px] -translate-x-1/2 rounded-full ${
                lowPerformanceMode ? 'blur-[90px]' : 'blur-[140px]'
              }`}
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(6,182,212,0.38) 0%, rgba(59,130,246,0.2) 52%, transparent 75%)',
              }}
            />
            {/* Calm Flowing SVG Waves */}
            <motion.svg
              viewBox="0 0 1440 320"
              preserveAspectRatio="none"
              className="absolute bottom-0 left-0 h-64 w-full opacity-30"
              animate={animationsPaused ? undefined : { x: [0, -40, 0] }}
              transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
            >
              <path
                fill="rgba(34, 211, 238, 0.22)"
                d="M0,192L60,186.7C120,181,240,171,360,181.3C480,192,600,224,720,218.7C840,213,960,171,1080,165.3C1200,160,1320,192,1380,208L1440,224L1440,320L0,320Z"
              />
              <path
                fill="rgba(59, 130, 246, 0.18)"
                d="M0,256L80,240C160,224,320,192,480,197.3C640,203,800,245,960,245.3C1120,245,1280,203,1360,181.3L1440,160L1440,320L0,320Z"
              />
            </motion.svg>
          </>
        )}

        {/* === WORLD 4: QUANTUM SPACE (Professional Mode) === */}
        {resolvedWorld === 'quantum' && (
          <>
            <motion.div
              animate={
                animationsPaused ? undefined : { opacity: [0.28, 0.44, 0.28] }
              }
              transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
              className={`absolute -top-28 left-1/2 h-[480px] w-[720px] -translate-x-1/2 rounded-full ${
                lowPerformanceMode ? 'blur-[90px]' : 'blur-[140px]'
              }`}
              style={{
                background:
                  'radial-gradient(ellipse at center, rgba(16,185,129,0.34) 0%, rgba(20,184,166,0.14) 50%, transparent 74%)',
              }}
            />
            {/* Subtle Digital Grid (Live Mode only — keeps Command Center organic) */}
            {!isCommandCenter && (
              <div
                className="absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(52,211,153,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(52,211,153,0.45) 1px, transparent 1px)',
                  backgroundSize: '56px 56px',
                  maskImage: 'radial-gradient(circle at 50% 45%, black 25%, transparent 78%)',
                  WebkitMaskImage:
                    'radial-gradient(circle at 50% 45%, black 25%, transparent 78%)',
                }}
              />
            )}
            {/* Geometric Quantum Rings */}
            <svg
              viewBox="0 0 800 800"
              className="absolute top-1/2 left-1/2 h-[620px] w-[620px] -translate-x-1/2 -translate-y-1/2 opacity-20"
            >
              <polygon
                points="400,60 694,230 694,570 400,740 106,570 106,230"
                fill="none"
                stroke="#34d399"
                strokeWidth="1"
              />
              <polygon
                points="400,130 634,265 634,535 400,670 166,535 166,265"
                fill="none"
                stroke="#14b8a6"
                strokeWidth="0.8"
                strokeDasharray="6 10"
              />
            </svg>
          </>
        )}

        {/* === FLOATING STARS / SPARKLES (Shared across Cosmic & Dream, subtle in Aurora) === */}
        {!lowPerformanceMode &&
          resolvedWorld !== 'minimal' &&
          resolvedWorld !== 'quantum' &&
          stars.map((s) => (
            <motion.span
              key={s.id}
              className="absolute rounded-full"
              style={{
                left: s.x,
                top: s.y,
                width: s.size,
                height: s.size,
                backgroundColor:
                  resolvedWorld === 'dream'
                    ? s.id % 2 === 0
                      ? '#fbcfe8'
                      : '#e9d5ff'
                    : s.id % 2 === 0
                    ? '#a5f3fc'
                    : '#ddd6fe',
                boxShadow:
                  resolvedWorld === 'dream'
                    ? '0 0 10px rgba(244,114,182,0.85)'
                    : '0 0 10px rgba(165,243,252,0.8)',
              }}
              animate={
                animationsPaused
                  ? { opacity: 0.45 }
                  : { opacity: [0.25, 0.9, 0.25], scale: [1, 1.35, 1] }
              }
              transition={{
                duration: 3.4 + (s.id % 3),
                delay: s.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          ))}
      </motion.div>

      {/* Layer 3: Reactive Companion State Atmosphere */}
      {/* Listening: Expanding Energy Waves */}
      {isListening && !animationsPaused && (
        <div className="absolute inset-0 flex items-center justify-center">
          <motion.div
            initial={{ scale: 0.4, opacity: 0.5 }}
            animate={{ scale: 1.5, opacity: 0 }}
            transition={{ duration: 2.2, repeat: Infinity, ease: 'easeOut' }}
            className="h-96 w-96 rounded-full border border-cyan-400/35"
          />
        </div>
      )}

      {/* Thinking: Rotating Violet Energy Pattern */}
      {isThinking && !animationsPaused && (
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ duration: 10, repeat: Infinity, ease: 'linear' }}
          className="absolute top-1/2 left-1/2 h-[460px] w-[460px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed border-violet-400/35"
        />
      )}

      {/* Speaking: Subtle Audio-Reactive Halo */}
      {isSpeaking && !animationsPaused && (
        <motion.div
          animate={{ opacity: [0.18, 0.42, 0.18], scale: [0.96, 1.06, 0.96] }}
          transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-1/2 left-1/2 h-[420px] w-[420px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl"
          style={{
            background:
              'radial-gradient(circle, rgba(34,211,238,0.28) 0%, transparent 70%)',
          }}
        />
      )}

      {/* Executing: Flowing Energy Streams (Demo Mode) */}
      {isExecuting && !animationsPaused && (
        <motion.div
          animate={{ x: ['-30%', '30%'] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute top-1/2 left-0 h-24 w-full -translate-y-1/2 blur-2xl"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(139,92,246,0.28) 45%, rgba(34,211,238,0.28) 55%, transparent 100%)',
          }}
        />
      )}

      {/* Success: Elegant Celebration Particles */}
      {isSuccess &&
        !animationsPaused &&
        celebrationParticles.map((p) => (
          <motion.span
            key={p.id}
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: -140, opacity: [0, 1, 0] }}
            transition={{ duration: 1.5, delay: p.delay, ease: 'easeOut' }}
            className="absolute bottom-1/3 h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_12px_#34d399]"
            style={{ left: p.x }}
          />
        ))}

      {/* Subtle Editorial Grain Texture */}
      <div className="editorial-grain pointer-events-none absolute inset-0" />

      {/* Atmospheric Vignette for Readable Captions & Controls */}
      <div
        className="absolute inset-0"
        style={{
          background: isCommandCenter
            ? 'radial-gradient(circle at 50% 45%, rgba(4,6,13,0.18) 25%, rgba(2,4,10,0.74) 100%)'
            : 'radial-gradient(circle at 50% 45%, transparent 35%, rgba(2,4,10,0.62) 100%)',
        }}
      />
    </div>
  );
};
