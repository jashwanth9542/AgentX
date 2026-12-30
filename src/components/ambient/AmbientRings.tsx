import React, { useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useAgentX } from '../../state/AgentXContext';

interface AmbientRingsProps {
  variant?: 'default' | 'hero';
}

export const AmbientRings: React.FC<AmbientRingsProps> = ({ variant = 'default' }) => {
  const { theme, companionMood } = useAgentX();
  const prefersReducedMotion = useReducedMotion();

  const isListening = companionMood === 'listening';
  const isThinking = companionMood === 'thinking';
  const isSpeaking = companionMood === 'speaking';
  const isExecuting = companionMood === 'executing';
  const isSleeping = companionMood === 'sleeping';
  const isError = companionMood === 'error';
  const isSuccess = companionMood === 'success';

  const isEnergized = isListening || isThinking || isSpeaking || isExecuting;

  const ringAccentRgb = isError
    ? '245, 158, 11'
    : isSuccess
    ? '16, 185, 129'
    : isThinking
    ? '139, 92, 246'
    : isListening
    ? '34, 211, 238'
    : theme.accentRgb;

  const ringSecondaryHex = isError
    ? '#fbbf24'
    : isSuccess
    ? '#34d399'
    : isListening
    ? '#22d3ee'
    : theme.secondaryHex;

  const ringAccentHex = isError
    ? '#f59e0b'
    : isSuccess
    ? '#10b981'
    : isThinking
    ? '#8b5cf6'
    : theme.accentHex;

  const speedMult = isEnergized
    ? 1.8 * theme.motionProfile.ringSpeedMultiplier
    : isSleeping
    ? 0.35
    : theme.motionProfile.ringSpeedMultiplier;

  const orbitalParticles = useMemo(
    () => [
      { id: 1, angle: 18, radius: variant === 'hero' ? 226 : 174, size: 3.8, delay: 0 },
      { id: 2, angle: 125, radius: variant === 'hero' ? 204 : 158, size: 2.8, delay: 0.7 },
      { id: 3, angle: 235, radius: variant === 'hero' ? 236 : 182, size: 3.2, delay: 1.4 },
      { id: 4, angle: 315, radius: variant === 'hero' ? 196 : 150, size: 2.4, delay: 2.1 },
    ],
    [variant]
  );

  const auraClass =
    variant === 'hero'
      ? 'h-80 w-80 sm:h-[440px] sm:w-[440px]'
      : 'h-72 w-72 sm:h-[360px] sm:w-[360px]';

  const outerSvgClass =
    variant === 'hero'
      ? 'h-[360px] w-[360px] sm:h-[490px] sm:w-[490px]'
      : 'h-[320px] w-[320px] sm:h-[400px] sm:w-[400px]';

  const midSvgClass =
    variant === 'hero'
      ? 'h-[300px] w-[300px] sm:h-[410px] sm:w-[410px]'
      : 'h-[270px] w-[270px] sm:h-[338px] sm:w-[338px]';

  const innerHaloClass =
    variant === 'hero'
      ? 'h-[250px] w-[250px] sm:h-[330px] sm:w-[330px]'
      : 'h-[220px] w-[220px] sm:h-[272px] sm:w-[272px]';

  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      {/* Volumetric core aura behind the robot */}
      <motion.div
        animate={
          prefersReducedMotion
            ? { opacity: isSleeping ? 0.14 : 0.3 }
            : {
                scale: isSpeaking
                  ? [1, 1.18, 1.04, 1.15, 1]
                  : isEnergized
                  ? [1, 1.12, 1]
                  : [1, 1.05, 1],
                opacity: isSleeping
                  ? 0.14
                  : isSpeaking
                  ? [0.42, 0.65, 0.42]
                  : isEnergized
                  ? [0.36, 0.56, 0.36]
                  : [0.24, 0.36, 0.24],
              }
        }
        transition={{
          duration: isSpeaking ? 1.1 : isEnergized ? 2.4 : 5.5,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className={`absolute rounded-full blur-3xl ${auraClass}`}
        style={{
          background: `radial-gradient(circle, rgba(${ringAccentRgb}, 0.44) 0%, rgba(${theme.secondaryRgb}, 0.18) 52%, transparent 74%)`,
        }}
      />

      {/* Expanding Cyan Pulse Rings when Listening */}
      {isListening && !prefersReducedMotion && (
        <>
          <motion.div
            initial={{ scale: 0.72, opacity: 0.65 }}
            animate={{ scale: 1.32, opacity: 0 }}
            transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
            className={`absolute rounded-full border-2 border-cyan-400/50 ${innerHaloClass}`}
          />
          <motion.div
            initial={{ scale: 0.72, opacity: 0.5 }}
            animate={{ scale: 1.32, opacity: 0 }}
            transition={{ duration: 1.8, delay: 0.9, repeat: Infinity, ease: 'easeOut' }}
            className={`absolute rounded-full border border-cyan-300/40 ${innerHaloClass}`}
          />
        </>
      )}

      {/* Outer holographic ring */}
      <motion.svg
        viewBox="0 0 420 420"
        className={`absolute ${outerSvgClass}`}
        animate={prefersReducedMotion ? undefined : { rotate: 360 }}
        transition={{ duration: 42 / speedMult, repeat: Infinity, ease: 'linear' }}
      >
        <circle
          cx="210"
          cy="210"
          r="198"
          fill="none"
          stroke={`rgba(${ringAccentRgb}, ${isSleeping ? 0.1 : 0.22})`}
          strokeWidth="1"
          strokeDasharray="10 16"
        />
        <path
          d="M 210 12 A 198 198 0 0 1 348 68"
          fill="none"
          stroke={ringAccentHex}
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity={isSleeping ? 0.2 : 0.7}
        />
        <circle
          cx="210"
          cy="12"
          r="3.4"
          fill={ringAccentHex}
          opacity={isSleeping ? 0.3 : 1}
          style={{ filter: `drop-shadow(0 0 7px ${ringAccentHex})` }}
        />
        {/* Extra orbiting task nodes when Executing */}
        {isExecuting && (
          <>
            <circle cx="408" cy="210" r="4" fill={ringSecondaryHex} />
            <circle cx="12" cy="210" r="4" fill={ringAccentHex} />
          </>
        )}
      </motion.svg>

      {/* Middle counter-rotating telemetry ring */}
      <motion.svg
        viewBox="0 0 360 360"
        className={`absolute ${midSvgClass}`}
        animate={prefersReducedMotion ? undefined : { rotate: -360 }}
        transition={{ duration: 30 / speedMult, repeat: Infinity, ease: 'linear' }}
      >
        <circle
          cx="180"
          cy="180"
          r="166"
          fill="none"
          stroke={`rgba(${theme.secondaryRgb}, ${isSleeping ? 0.1 : 0.24})`}
          strokeWidth="1.3"
          strokeDasharray="52 24 12 24"
        />
        <circle
          cx="346"
          cy="180"
          r="2.8"
          fill={ringSecondaryHex}
          opacity={isSleeping ? 0.3 : 1}
          style={{ filter: `drop-shadow(0 0 7px ${ringSecondaryHex})` }}
        />
      </motion.svg>

      {/* Inner holographic halo */}
      <motion.div
        animate={
          prefersReducedMotion
            ? undefined
            : { scale: isEnergized ? [0.98, 1.03, 0.98] : [0.99, 1.01, 0.99] }
        }
        transition={{ duration: 4, repeat: Infinity, ease: 'easeInOut' }}
        className={`absolute rounded-full border ${innerHaloClass}`}
        style={{
          borderColor: `rgba(${ringAccentRgb}, ${isSleeping ? 0.12 : 0.26})`,
          boxShadow: `inset 0 0 36px rgba(${ringAccentRgb}, ${isSleeping ? 0.04 : 0.12})`,
        }}
      />

      {/* Subtle orbiting micro-particles around the robot */}
      {!prefersReducedMotion &&
        !isSleeping &&
        orbitalParticles.map((p) => (
          <motion.div
            key={p.id}
            className="absolute"
            style={{
              width: p.radius * 2,
              height: p.radius * 2,
            }}
            initial={{ rotate: p.angle }}
            animate={{ rotate: p.angle + 360 }}
            transition={{
              duration: (24 + p.id * 4) / speedMult,
              repeat: Infinity,
              ease: 'linear',
            }}
          >
            <motion.span
              className="block rounded-full"
              style={{
                width: p.size,
                height: p.size,
                backgroundColor: p.id % 2 === 0 ? ringSecondaryHex : ringAccentHex,
                boxShadow: `0 0 8px ${p.id % 2 === 0 ? ringSecondaryHex : ringAccentHex}`,
              }}
              animate={{ opacity: [0.35, 0.9, 0.35] }}
              transition={{ duration: 2.8, delay: p.delay, repeat: Infinity }}
            />
          </motion.div>
        ))}
    </div>
  );
};
