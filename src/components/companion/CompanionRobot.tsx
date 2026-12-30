import React, { useEffect, useRef, useState } from 'react';
import {
  AnimatePresence,
  motion,
  useMotionValue,
  useReducedMotion,
  useSpring,
} from 'framer-motion';
import { useAgentX } from '../../state/AgentXContext';

interface CompanionRobotProps {
  variant?: 'default' | 'hero';
  isDragging?: boolean;
  onHoverChange?: (hovering: boolean) => void;
}

export const CompanionRobot: React.FC<CompanionRobotProps> = ({
  variant = 'default',
  isDragging = false,
  onHoverChange,
}) => {
  const {
    theme,
    companionMood,
    cuteQuirk,
    chameleonSettings,
    isWakingUp,
    isSwitchingPersonality,
    triggerDemoState,
  } = useAgentX();
  const prefersReducedMotion = useReducedMotion();
  const containerRef = useRef<HTMLButtonElement | null>(null);
  const [isBlinking, setIsBlinking] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  // Smooth 60fps cursor tracking for eyes & subtle head parallax
  const rawEyeX = useMotionValue(0);
  const rawEyeY = useMotionValue(0);
  const rawHeadRotate = useMotionValue(0);

  const eyeX = useSpring(rawEyeX, { stiffness: 180, damping: 22 });
  const eyeY = useSpring(rawEyeY, { stiffness: 180, damping: 22 });
  const headRotate = useSpring(rawHeadRotate, { stiffness: 120, damping: 20 });

  // Natural irregular blinking cycle
  useEffect(() => {
    if (prefersReducedMotion || companionMood === 'sleeping') {
      return;
    }

    let blinkTimeout: number;
    let resetTimeout: number;

    const scheduleNextBlink = () => {
      const delay = 2400 + Math.random() * 3200;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        resetTimeout = window.setTimeout(() => {
          setIsBlinking(false);
          scheduleNextBlink();
        }, 145);
      }, delay);
    };

    scheduleNextBlink();
    return () => {
      window.clearTimeout(blinkTimeout);
      window.clearTimeout(resetTimeout);
    };
  }, [companionMood, prefersReducedMotion]);

  // Global mouse tracking relative to robot center
  useEffect(() => {
    if (prefersReducedMotion || companionMood === 'sleeping') {
      rawEyeX.set(0);
      rawEyeY.set(0);
      rawHeadRotate.set(0);
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      const dx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 220);
      const dy = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 220);

      const clampedX = Math.max(-1, Math.min(1, dx));
      const clampedY = Math.max(-1, Math.min(1, dy));

      rawEyeX.set(clampedX * 8.5);
      rawEyeY.set(clampedY * 6.5);
      rawHeadRotate.set(clampedX * 4.5);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => window.removeEventListener('pointermove', handlePointerMove);
  }, [companionMood, prefersReducedMotion, rawEyeX, rawEyeY, rawHeadRotate]);

  const handleTap = () => {
    triggerDemoState('happy');
  };

  const effectiveBlinking =
    isBlinking && !prefersReducedMotion && companionMood !== 'sleeping';

  const isHappy =
    companionMood === 'happy' ||
    companionMood === 'success' ||
    companionMood === 'celebrating';
  const isSleeping = companionMood === 'sleeping';
  const isThinking = companionMood === 'thinking';
  const isListening = companionMood === 'listening';
  const isSpeaking = companionMood === 'speaking';
  const isExecuting = companionMood === 'executing';
  const isConfused = companionMood === 'confused';
  const isError = companionMood === 'error';
  const isExcited =
    companionMood === 'excited' || Boolean(isDragging && !isError && !isSleeping);
  const isCurious =
    companionMood === 'curious' || (isHovered && !isDragging && companionMood === 'idle');

  const isFocused = companionMood === 'focused';
  const fallbackEyeColor = isError
    ? '#fbbf24'
    : companionMood === 'success' || companionMood === 'celebrating'
    ? '#34d399'
    : theme.secondaryHex;

  const fallbackAccentColor = isError
    ? '#f59e0b'
    : companionMood === 'success' || companionMood === 'celebrating'
    ? '#10b981'
    : theme.accentHex;

  const eyeColor = chameleonSettings.enabled
    ? `var(--ax-cham-eye, ${fallbackEyeColor})`
    : fallbackEyeColor;

  const accentColor = chameleonSettings.enabled
    ? `var(--ax-cham-accent, ${fallbackAccentColor})`
    : fallbackAccentColor;

  const { floatDistance, floatDuration, bounceScale } = theme.motionProfile;

  // Floating & mood-based body motion
  const bodyAnimate = prefersReducedMotion
    ? undefined
    : cuteQuirk === 'spin'
    ? {
        rotate: [0, 360],
        y: [0, -14, 0],
      }
    : cuteQuirk === 'dance'
    ? {
        y: [0, -12, 0, -12, 0],
        rotate: [0, -7, 7, -7, 0],
      }
    : isExcited
    ? {
        y: [0, -22, 0, -14, 0],
        scale: [1, bounceScale * 1.04, 0.97, 1.03, 1],
      }
    : isHappy || isWakingUp || isSwitchingPersonality
    ? {
        y: [0, -18, 0, -8, 0],
        scale: [1, bounceScale, 0.98, 1.02, 1],
      }
    : isCurious
    ? {
        y: [0, -floatDistance * 0.7, 0],
        rotate: [0, 5, 3, 0],
      }
    : isError
    ? {
        x: [0, -6, 6, -4, 4, 0],
        y: [0, -4, 0],
      }
    : isConfused
    ? {
        y: [0, -floatDistance * 0.6, 0],
        rotate: [0, -4, -3, 0],
      }
    : isSleeping
    ? {
        y: [0, -4, 0],
        scale: [1, 0.99, 1],
      }
    : {
        y: [0, -floatDistance, 0],
      };

  const bodyTransition =
    cuteQuirk === 'spin' || cuteQuirk === 'dance'
      ? { duration: 0.9, ease: 'easeInOut' as const }
      : isHappy || isExcited || isWakingUp || isSwitchingPersonality || isError
      ? { duration: 0.75, ease: 'easeOut' as const }
      : {
          duration: isSleeping ? 6.5 : floatDuration,
          repeat: Infinity,
          ease: 'easeInOut' as const,
        };

  return (
    <motion.button
      ref={containerRef}
      type="button"
      onClick={handleTap}
      onPointerEnter={() => {
        setIsHovered(true);
        onHoverChange?.(true);
      }}
      onPointerLeave={() => {
        setIsHovered(false);
        onHoverChange?.(false);
      }}
      aria-label={`AgentX Companion (${companionMood}) — click to interact`}
      className="group relative z-10 flex cursor-pointer items-center justify-center focus:outline-none"
      animate={bodyAnimate}
      transition={bodyTransition}
      whileHover={prefersReducedMotion ? undefined : { scale: 1.03 }}
      whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
    >
      {/* Subtle Zzz sleep indicator */}
      <AnimatePresence>
        {isSleeping && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: [0.3, 0.85, 0.3], y: [-2, -12, -2] }}
            exit={{ opacity: 0 }}
            transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut' }}
            className="font-display pointer-events-none absolute top-4 right-8 z-20 text-sm font-semibold tracking-widest text-slate-300/80 sm:top-6 sm:right-10"
          >
            z z Z
          </motion.div>
        )}
      </AnimatePresence>

      {/* ~1.7x larger pseudo-3D SVG Companion (and Hero scale in Live Mode) */}
      <svg
        viewBox="0 0 320 330"
        className={
          variant === 'hero'
            ? 'h-80 w-80 drop-shadow-[0_32px_60px_rgba(0,0,0,0.78)] sm:h-[390px] sm:w-[390px] md:h-[420px] md:w-[420px]'
            : 'h-72 w-72 drop-shadow-[0_28px_48px_rgba(0,0,0,0.72)] sm:h-[336px] sm:w-[336px]'
        }
      >
        <defs>
          {/* Smooth metallic white / silver shell gradients */}
          <radialGradient id="axShellWhite" cx="34%" cy="24%" r="78%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="42%" stopColor="#eef2f7" />
            <stop offset="76%" stopColor="#cbd5e1" />
            <stop offset="100%" stopColor="#94a3b8" />
          </radialGradient>

          <linearGradient id="axShellBody" x1="15%" y1="0%" x2="85%" y2="100%">
            <stop offset="0%" stopColor="#f8fafc" />
            <stop offset="50%" stopColor="#dce3ec" />
            <stop offset="100%" stopColor="#94a3b8" />
          </linearGradient>

          <linearGradient id="axSideModule" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#e2e8f0" />
            <stop offset="55%" stopColor="#94a3b8" />
            <stop offset="100%" stopColor="#475569" />
          </linearGradient>

          {/* Rounded black glass face display */}
          <linearGradient id="axGlassVisor" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#090e1c" />
            <stop offset="55%" stopColor="#050811" />
            <stop offset="100%" stopColor="#0c1428" />
          </linearGradient>

          <linearGradient id="axGlassSheen" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(255,255,255,0.22)" />
            <stop offset="100%" stopColor="rgba(255,255,255,0)" />
          </linearGradient>

          <linearGradient id="axAccentBeam" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={accentColor} />
            <stop offset="100%" stopColor={eyeColor} />
          </linearGradient>

          <filter id="axSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="10" stdDeviation="8" floodColor="#020617" floodOpacity="0.45" />
          </filter>
        </defs>

        {/* Ground levitation ambient shadow */}
        <motion.ellipse
          cx="160"
          cy="308"
          rx="62"
          ry="10"
          fill={`rgba(${theme.accentRgb}, ${isSleeping ? 0.14 : 0.28})`}
          animate={
            prefersReducedMotion
              ? undefined
              : { rx: [62, 50, 62], opacity: [0.38, 0.2, 0.38] }
          }
          transition={{ duration: floatDuration, repeat: Infinity, ease: 'easeInOut' }}
        />

        {/* Compact Floating Robotic Body */}
        <g filter="url(#axSoftShadow)">
          {/* Left & Right Floating Mini Stabilizer Arms */}
          <motion.path
            d="M 88 214 C 70 218, 64 238, 74 252 C 80 260, 92 256, 94 244 Z"
            fill="url(#axShellBody)"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="1.2"
            animate={
              prefersReducedMotion
                ? undefined
                : isHappy
                ? { y: [0, -8, 0], rotate: [0, -8, 0] }
                : { y: [0, 3, 0] }
            }
            transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
          />
          <motion.path
            d="M 232 214 C 250 218, 256 238, 246 252 C 240 260, 228 256, 226 244 Z"
            fill="url(#axShellBody)"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="1.2"
            animate={
              prefersReducedMotion
                ? undefined
                : cuteQuirk === 'wave'
                ? { y: [0, -14, -8, -14, 0], rotate: [0, 22, -6, 22, 0] }
                : isHappy
                ? { y: [0, -8, 0], rotate: [0, 8, 0] }
                : { y: [0, 3, 0] }
            }
            transition={{ duration: cuteQuirk === 'wave' ? 1.1 : 2.6, repeat: cuteQuirk === 'wave' ? 0 : Infinity, ease: 'easeInOut', delay: 0.2 }}
          />

          {/* Sculpted Metallic Torso with subtle Chameleon rim reflection */}
          <path
            d="M 102 204 C 102 194, 218 194, 218 204 L 204 260 C 199 276, 182 284, 160 284 C 138 284, 121 276, 116 260 Z"
            fill="url(#axShellBody)"
            stroke={chameleonSettings.enabled ? accentColor : 'rgba(255,255,255,0.75)'}
            strokeOpacity={chameleonSettings.enabled ? 0.55 : 1}
            strokeWidth="1.6"
            style={{ transition: 'stroke 1.1s ease' }}
          />

          {/* Subtle collar / neck shadow */}
          <ellipse cx="160" cy="202" rx="44" ry="8" fill="#0f172a" opacity="0.55" />

          {/* Chest Glass Reactor Medallion */}
          <circle
            cx="160"
            cy="238"
            r="20"
            fill="#070b16"
            stroke="rgba(255,255,255,0.22)"
            strokeWidth="1.5"
          />
          <motion.circle
            cx="160"
            cy="238"
            r="12"
            fill={`rgba(${theme.accentRgb}, 0.22)`}
            stroke={accentColor}
            strokeWidth="2.2"
            animate={
              prefersReducedMotion
                ? undefined
                : isExecuting || isThinking
                ? { scale: [1, 1.22, 1], opacity: [0.7, 1, 0.7] }
                : { scale: [1, 1.07, 1], opacity: [0.75, 0.95, 0.75] }
            }
            transition={{ duration: isExecuting ? 0.85 : 2.8, repeat: Infinity }}
            style={{ filter: `drop-shadow(0 0 9px ${accentColor})` }}
          />
          <circle cx="160" cy="238" r="5" fill={eyeColor} />

          {/* Hover thruster glow under torso */}
          <ellipse
            cx="160"
            cy="286"
            rx="24"
            ry="4"
            fill={eyeColor}
            opacity={isSleeping ? 0.2 : 0.55}
            style={{ filter: `blur(4px)` }}
          />
        </g>

        {/* Head Assembly with subtle cursor-reactive tilt */}
        <motion.g
          style={{
            rotate: headRotate,
            transformOrigin: '160px 135px',
          }}
        >
          {/* Futuristic Side Modules (Left & Right Sensor Pods) */}
          <g>
            {/* Left pod */}
            <rect
              x="44"
              y="102"
              width="20"
              height="62"
              rx="10"
              fill="url(#axSideModule)"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.2"
            />
            <motion.rect
              x="49"
              y="118"
              width="4"
              height="30"
              rx="2"
              fill={eyeColor}
              animate={
                isListening && !prefersReducedMotion
                  ? { opacity: [0.4, 1, 0.4], height: [24, 34, 24], y: [121, 116, 121] }
                  : { opacity: isSleeping ? 0.25 : 0.85 }
              }
              transition={{ duration: 0.7, repeat: Infinity }}
              style={{ filter: `drop-shadow(0 0 6px ${eyeColor})` }}
            />

            {/* Right pod */}
            <rect
              x="256"
              y="102"
              width="20"
              height="62"
              rx="10"
              fill="url(#axSideModule)"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.2"
            />
            <motion.rect
              x="267"
              y="118"
              width="4"
              height="30"
              rx="2"
              fill={eyeColor}
              animate={
                isListening && !prefersReducedMotion
                  ? { opacity: [0.4, 1, 0.4], height: [24, 34, 24], y: [121, 116, 121] }
                  : { opacity: isSleeping ? 0.25 : 0.85 }
              }
              transition={{ duration: 0.7, repeat: Infinity, delay: 0.15 }}
              style={{ filter: `drop-shadow(0 0 6px ${eyeColor})` }}
            />
          </g>

          {/* Sleek Top Fin / Neural Antenna */}
          <path
            d="M 155 48 C 155 32, 165 32, 165 48 Z"
            fill="url(#axShellWhite)"
            stroke="rgba(255,255,255,0.6)"
            strokeWidth="1"
          />
          <motion.circle
            cx="160"
            cy="30"
            r="5.5"
            fill={eyeColor}
            animate={
              prefersReducedMotion
                ? undefined
                : isThinking || isExecuting
                ? { scale: [1, 1.35, 1], opacity: [0.55, 1, 0.55] }
                : { opacity: isSleeping ? 0.25 : [0.7, 1, 0.7] }
            }
            transition={{ duration: isThinking ? 0.7 : 2.6, repeat: Infinity }}
            style={{ filter: `drop-shadow(0 0 10px ${eyeColor})` }}
          />

          {/* Metallic White / Silver Sculpted Head Shell with subtle Chameleon reflection */}
          <rect
            x="60"
            y="48"
            width="200"
            height="156"
            rx="64"
            fill="url(#axShellWhite)"
            stroke={chameleonSettings.enabled ? eyeColor : 'rgba(255,255,255,0.85)'}
            strokeOpacity={chameleonSettings.enabled ? 0.55 : 1}
            strokeWidth="2"
            filter="url(#axSoftShadow)"
            style={{ transition: 'stroke 1.1s ease' }}
          />

          {/* Subtle top specular rim highlight */}
          <path
            d="M 102 55 Q 160 47 218 55"
            fill="none"
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="3"
            strokeLinecap="round"
          />

          {/* Rounded Black Glass Face Display */}
          <rect
            x="78"
            y="72"
            width="164"
            height="108"
            rx="42"
            fill="url(#axGlassVisor)"
            stroke={accentColor}
            strokeOpacity={isSleeping ? 0.25 : 0.55}
            strokeWidth="2"
          />

          {/* Curved Glass Reflection Sheen */}
          <path
            d="M 98 84 Q 160 74 222 84 Q 214 108 160 104 Q 106 108 98 84 Z"
            fill="url(#axGlassSheen)"
            opacity="0.45"
          />

          {/* Expressive Digital Eyes Group (follows mouse cursor) */}
          <motion.g style={{ x: eyeX, y: eyeY }}>
            {isSleeping ? (
              <>
                <path
                  d="M 106 128 Q 123 136 140 128"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  opacity="0.65"
                />
                <path
                  d="M 180 128 Q 197 136 214 128"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  opacity="0.65"
                />
              </>
            ) : isHappy || isExcited ? (
              <>
                <path
                  d="M 104 130 Q 123 108 142 130"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 10px ${eyeColor})` }}
                />
                <path
                  d="M 178 130 Q 197 108 216 130"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="5.5"
                  strokeLinecap="round"
                  style={{ filter: `drop-shadow(0 0 10px ${eyeColor})` }}
                />
              </>
            ) : isError ? (
              <>
                {/* Concerned, gentle amber eyes */}
                <path
                  d="M 106 116 Q 122 108 138 119"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  opacity="0.85"
                />
                <rect
                  x="110"
                  y="122"
                  width="24"
                  height="18"
                  rx="9"
                  fill={eyeColor}
                  style={{ filter: `drop-shadow(0 0 8px ${eyeColor})` }}
                />
                <path
                  d="M 182 119 Q 198 108 214 116"
                  fill="none"
                  stroke={eyeColor}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  opacity="0.85"
                />
                <rect
                  x="186"
                  y="122"
                  width="24"
                  height="18"
                  rx="9"
                  fill={eyeColor}
                  style={{ filter: `drop-shadow(0 0 8px ${eyeColor})` }}
                />
              </>
            ) : (
              <>
                {/* Left Eye */}
                <motion.rect
                  x="108"
                  width="28"
                  rx="14"
                  fill={eyeColor}
                  animate={{
                    height: effectiveBlinking
                      ? 4
                      : isListening
                      ? 34
                      : isCurious
                      ? 24
                      : isFocused
                      ? 22
                      : isConfused
                      ? 22
                      : isThinking
                      ? 20
                      : 30,
                    y: effectiveBlinking
                      ? 124
                      : isListening
                      ? 109
                      : isCurious
                      ? 114
                      : isFocused
                      ? 115
                      : isConfused
                      ? 116
                      : isThinking
                      ? 114
                      : 111,
                    opacity: isThinking ? [0.65, 1, 0.65] : 1,
                  }}
                  transition={{ duration: 0.14 }}
                  style={{ filter: `drop-shadow(0 0 12px ${eyeColor})` }}
                />

                {/* Right Eye */}
                <motion.rect
                  x="184"
                  width="28"
                  rx="14"
                  fill={eyeColor}
                  animate={{
                    height: effectiveBlinking
                      ? 4
                      : isListening || isCurious
                      ? 34
                      : isFocused
                      ? 22
                      : isConfused
                      ? 30
                      : isThinking
                      ? 20
                      : 30,
                    y: effectiveBlinking
                      ? 124
                      : isListening || isCurious
                      ? 109
                      : isFocused
                      ? 115
                      : isConfused
                      ? 109
                      : isThinking
                      ? 114
                      : 111,
                    opacity: isThinking ? [0.65, 1, 0.65] : 1,
                  }}
                  transition={{ duration: 0.14 }}
                  style={{ filter: `drop-shadow(0 0 12px ${eyeColor})` }}
                />

                {/* Eye Catchlights */}
                {!effectiveBlinking && (
                  <>
                    <circle cx="117" cy="119" r="3.6" fill="#ffffff" opacity="0.9" />
                    <circle cx="193" cy="119" r="3.6" fill="#ffffff" opacity="0.9" />
                  </>
                )}
              </>
            )}

            {/* Subtle Cheek Accents */}
            <circle
              cx="98"
              cy="144"
              r="3.2"
              fill={accentColor}
              opacity={isSleeping ? 0.2 : 0.65}
            />
            <circle
              cx="222"
              cy="144"
              r="3.2"
              fill={accentColor}
              opacity={isSleeping ? 0.2 : 0.65}
            />
          </motion.g>

          {/* Mouth / Voice Waveform / Thinking Indicator on Lower Visor */}
          {isSpeaking ? (
            <g>
              {[142, 151, 160, 169, 178].map((barX, idx) => (
                <motion.rect
                  key={barX}
                  x={barX - 2}
                  width="4"
                  rx="2"
                  fill={eyeColor}
                  animate={
                    prefersReducedMotion
                      ? { height: 6, y: 155 }
                      : {
                          height: [4, idx % 2 === 0 ? 14 : 9, 4],
                          y: [156, idx % 2 === 0 ? 151 : 153.5, 156],
                        }
                  }
                  transition={{
                    duration: 0.45,
                    delay: idx * 0.08,
                    repeat: Infinity,
                    ease: 'easeInOut',
                  }}
                />
              ))}
            </g>
          ) : isThinking ? (
            <g>
              {[148, 160, 172].map((dotX, idx) => (
                <motion.circle
                  key={dotX}
                  cx={dotX}
                  cy="158"
                  r="2.6"
                  fill={eyeColor}
                  animate={
                    prefersReducedMotion
                      ? { opacity: 0.7 }
                      : { opacity: [0.25, 1, 0.25], y: [0, -3, 0] }
                  }
                  transition={{
                    duration: 0.9,
                    delay: idx * 0.18,
                    repeat: Infinity,
                  }}
                />
              ))}
            </g>
          ) : isHappy ? (
            <path
              d="M 148 153 Q 160 163 172 153"
              fill="none"
              stroke={eyeColor}
              strokeWidth="3"
              strokeLinecap="round"
              opacity="0.9"
            />
          ) : isConfused ? (
            <path
              d="M 150 157 Q 160 153 170 158"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.6"
              strokeLinecap="round"
              opacity="0.75"
            />
          ) : !isSleeping && !isError ? (
            <path
              d="M 152 156 Q 160 160 168 156"
              fill="none"
              stroke={eyeColor}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.55"
            />
          ) : null}
        </motion.g>
      </svg>
    </motion.button>
  );
};
