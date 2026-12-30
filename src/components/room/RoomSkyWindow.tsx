import React from 'react';
import { motion } from 'framer-motion';
import type { RoomEnvironmentPreset } from '../../types/agentx';
import type { RoomPalette } from './roomPalette';

interface RoomSkyWindowProps {
  environment: Exclude<RoomEnvironmentPreset, 'auto'>;
  palette: RoomPalette;
  paused: boolean;
  onClickWindow: () => void;
}

export const RoomSkyWindow: React.FC<RoomSkyWindowProps> = ({
  environment,
  palette,
  paused,
  onClickWindow,
}) => {
  const skyGrad =
    environment === 'sunny-morning'
      ? { top: '#7ec8f8', bottom: '#fde8d7' }
      : environment === 'golden-sunset'
      ? { top: '#9d75cb', bottom: '#ff9e7d' }
      : environment === 'rainy-evening'
      ? { top: '#2b345c', bottom: '#5b568a' }
      : { top: '#141736', bottom: '#2f295c' };

  const cityColor =
    environment === 'sunny-morning'
      ? '#6b7fa8'
      : environment === 'golden-sunset'
      ? '#5b4275'
      : '#1b1d36';

  const isNightOrRain =
    environment === 'rainy-evening' || environment === 'cozy-midnight';

  return (
    <button
      type="button"
      onClick={onClickWindow}
      aria-label={`Panoramic window (${environment.replace('-', ' ')}) — click to change room environment`}
      title="Click window to change room environment"
      className="group relative h-full w-full cursor-pointer overflow-hidden rounded-[22px] border-4 text-left shadow-inner transition-transform duration-300 hover:scale-[1.01] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
      style={{
        borderColor: palette.trim,
        boxShadow: 'inset 0 8px 24px rgba(0,0,0,0.35), 0 12px 28px rgba(0,0,0,0.28)',
      }}
    >
      <svg viewBox="0 0 420 230" className="h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="axWindowSky" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={skyGrad.top} />
            <stop offset="100%" stopColor={skyGrad.bottom} />
          </linearGradient>
        </defs>

        {/* Sky */}
        <rect width="420" height="230" fill="url(#axWindowSky)" />

        {/* Sun / Moon */}
        {environment === 'sunny-morning' && (
          <circle cx="330" cy="56" r="24" fill="#fff5cc" opacity="0.92" />
        )}
        {environment === 'golden-sunset' && (
          <circle cx="215" cy="128" r="34" fill="#ffd2a6" opacity="0.88" />
        )}
        {environment === 'cozy-midnight' && (
          <>
            <circle cx="325" cy="52" r="18" fill="#fef3c7" opacity="0.9" />
            <circle cx="332" cy="48" r="15" fill={skyGrad.top} />
            {[
              [65, 38],
              [125, 62],
              [195, 30],
              [260, 56],
              [375, 84],
            ].map(([sx, sy], idx) => (
              <motion.circle
                key={idx}
                cx={sx}
                cy={sy}
                r="1.8"
                fill="#fff8dc"
                animate={paused ? undefined : { opacity: [0.35, 1, 0.35] }}
                transition={{ duration: 2.6 + idx * 0.4, repeat: Infinity }}
              />
            ))}
          </>
        )}

        {/* Drifting Clouds */}
        <motion.g
          animate={paused ? undefined : { x: [-16, 18, -16] }}
          transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
          opacity={isNightOrRain ? 0.25 : 0.72}
        >
          <path
            d="M 55 72 Q 70 55 90 65 Q 108 54 122 68 Q 134 70 130 82 L 52 82 Z"
            fill="#ffffff"
          />
          <path
            d="M 245 86 Q 260 72 278 80 Q 294 70 308 84 Q 318 88 312 96 L 242 96 Z"
            fill="#ffffff"
          />
        </motion.g>

        {/* Stylized City Skyline */}
        <g fill={cityColor}>
          <rect x="0" y="150" width="44" height="80" rx="3" />
          <rect x="40" y="128" width="52" height="102" rx="3" />
          <rect x="88" y="158" width="38" height="72" rx="3" />
          <rect x="122" y="118" width="56" height="112" rx="4" />
          <rect x="174" y="146" width="48" height="84" rx="3" />
          <rect x="218" y="132" width="58" height="98" rx="4" />
          <rect x="272" y="154" width="42" height="76" rx="3" />
          <rect x="310" y="122" width="54" height="108" rx="4" />
          <rect x="360" y="144" width="60" height="86" rx="3" />
        </g>

        {/* Warm Lit City Windows */}
        <g fill="#ffe8a3" opacity={isNightOrRain ? 0.82 : 0.3}>
          <rect x="52" y="142" width="6" height="8" rx="1" />
          <rect x="66" y="142" width="6" height="8" rx="1" />
          <rect x="52" y="160" width="6" height="8" rx="1" />
          <rect x="136" y="134" width="7" height="9" rx="1" />
          <rect x="152" y="134" width="7" height="9" rx="1" />
          <rect x="136" y="154" width="7" height="9" rx="1" />
          <rect x="232" y="148" width="7" height="9" rx="1" />
          <rect x="248" y="148" width="7" height="9" rx="1" />
          <rect x="324" y="138" width="7" height="9" rx="1" />
          <rect x="340" y="158" width="7" height="9" rx="1" />
        </g>

        {/* Rainy Evening Streaks */}
        {environment === 'rainy-evening' && !paused && (
          <g stroke="#cbd5ff" strokeWidth="1.2" opacity="0.45">
            {[45, 95, 145, 195, 245, 295, 345, 390].map((rx, idx) => (
              <motion.line
                key={rx}
                x1={rx}
                y1="0"
                x2={rx - 10}
                y2="34"
                animate={{ y: [-30, 240] }}
                transition={{
                  duration: 1.1 + (idx % 3) * 0.25,
                  delay: idx * 0.14,
                  repeat: Infinity,
                  ease: 'linear',
                }}
              />
            ))}
          </g>
        )}

        {/* Window Mullion Frame */}
        <line x1="210" y1="0" x2="210" y2="230" stroke={palette.trim} strokeWidth="5" />
      </svg>

      {/* Soft Swaying Curtains */}
      <motion.div
        animate={paused ? undefined : { skewX: [0, 1.5, 0] }}
        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-0 left-0 h-full w-8 rounded-br-3xl opacity-85 sm:w-10"
        style={{ backgroundColor: palette.curtain }}
      />
      <motion.div
        animate={paused ? undefined : { skewX: [0, -1.5, 0] }}
        transition={{ duration: 6.5, repeat: Infinity, ease: 'easeInOut' }}
        className="pointer-events-none absolute top-0 right-0 h-full w-8 rounded-bl-3xl opacity-85 sm:w-10"
        style={{ backgroundColor: palette.curtain }}
      />

      {/* Hover Hint Pill */}
      <span className="pointer-events-none absolute right-3 bottom-2.5 rounded-full bg-black/45 px-2.5 py-0.5 text-[10px] font-medium text-white opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100">
        Change Sky
      </span>
    </button>
  );
};
