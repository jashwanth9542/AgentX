import { useCallback, useEffect, useRef, useState } from 'react';
import type { MotionValue } from 'framer-motion';
import type {
  ChameleonSettings,
  CompanionMood,
  CuteQuirk,
  PersonalityTheme,
} from '../types/agentx';

interface ColorPair {
  eye: string;
  accent: string;
}

const DESTINATION_PALETTES: ColorPair[] = [
  { eye: '#c4b5fd', accent: '#a78bfa' }, // Soft Lavender
  { eye: '#67e8f9', accent: '#818cf8' }, // Aqua Indigo
  { eye: '#f9a8d4', accent: '#c084fc' }, // Rose Violet
  { eye: '#fed7aa', accent: '#fb7185' }, // Warm Peach Coral
  { eye: '#6ee7b7', accent: '#38bdf8' }, // Mint Sky
  { eye: '#a5b4fc', accent: '#f472b6' }, // Periwinkle Pink
];

function applyChameleonVars(eye: string, accent: string, glowIntensity: number) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.style.setProperty('--ax-cham-eye', eye);
  root.style.setProperty('--ax-cham-accent', accent);
  root.style.setProperty('--ax-cham-glow-opacity', String(glowIntensity));
}

export function useChameleonEngine(params: {
  x: MotionValue<number>;
  y: MotionValue<number>;
  isDragging: boolean;
  companionMood: CompanionMood;
  cuteQuirk: CuteQuirk;
  settings: ChameleonSettings;
  theme: PersonalityTheme;
  isPaused: boolean;
}) {
  const {
    x,
    y,
    isDragging,
    companionMood,
    cuteQuirk,
    settings,
    theme,
    isPaused,
  } = params;

  const [isMovingFast, setIsMovingFast] = useState(false);
  const lastPosRef = useRef({ x: 0, y: 0, time: 0 });
  const lastPaletteIdxRef = useRef(0);
  const destinationPaletteRef = useRef<ColorPair>(DESTINATION_PALETTES[0]);
  const hueRef = useRef(265);

  const pickDestinationPalette = useCallback(() => {
    let nextIdx = Math.floor(Math.random() * DESTINATION_PALETTES.length);
    if (nextIdx === lastPaletteIdxRef.current) {
      nextIdx = (nextIdx + 1) % DESTINATION_PALETTES.length;
    }
    lastPaletteIdxRef.current = nextIdx;
    destinationPaletteRef.current = DESTINATION_PALETTES[nextIdx];
  }, []);

  // Initialize CSS vars cleanly
  useEffect(() => {
    applyChameleonVars(
      theme.secondaryHex,
      theme.accentHex,
      settings.glowIntensity
    );
  }, [theme.secondaryHex, theme.accentHex, settings.glowIntensity]);

  // Speed & Priority Colour Loop (CSS vars only — zero per-frame React re-renders)
  useEffect(() => {
    if (!settings.enabled) {
      applyChameleonVars(theme.secondaryHex, theme.accentHex, settings.glowIntensity);
      return;
    }

    // Priority 1: Communication / State Overrides
    if (companionMood === 'error') {
      applyChameleonVars('#fbbf24', '#f59e0b', settings.glowIntensity);
      return;
    }
    if (companionMood === 'listening') {
      applyChameleonVars('#22d3ee', '#06b6d4', settings.glowIntensity);
      return;
    }
    if (companionMood === 'thinking') {
      applyChameleonVars('#a855f7', '#c084fc', settings.glowIntensity);
      return;
    }
    if (companionMood === 'speaking') {
      applyChameleonVars('#38bdf8', '#818cf8', settings.glowIntensity);
      return;
    }
    if (companionMood === 'success') {
      applyChameleonVars('#34d399', '#10b981', settings.glowIntensity);
      return;
    }
    if (companionMood === 'celebrating') {
      if (isPaused) {
        applyChameleonVars('#a855f7', '#22d3ee', settings.glowIntensity);
        return;
      }
      const celebTimer = window.setInterval(() => {
        hueRef.current = (hueRef.current + 18) % 360;
        const primary = `hsl(${hueRef.current}, 88%, 68%)`;
        const secondary = `hsl(${(hueRef.current + 65) % 360}, 85%, 64%)`;
        applyChameleonVars(primary, secondary, settings.glowIntensity);
      }, 220);
      return () => window.clearInterval(celebTimer);
    }
    if (companionMood === 'sleeping') {
      applyChameleonVars('#cbd5e1', '#94a3b8', Math.min(0.28, settings.glowIntensity));
      return;
    }

    // Priority 2: Fixed Custom Color
    if (settings.colorMode === 'fixed') {
      applyChameleonVars(
        settings.fixedColorHex,
        settings.fixedColorHex,
        settings.glowIntensity
      );
      return;
    }

    if (isPaused) {
      applyChameleonVars('#c4b5fd', '#a78bfa', settings.glowIntensity);
      return;
    }

    lastPosRef.current = { x: x.get(), y: y.get(), time: performance.now() };

    const interval = window.setInterval(() => {
      const now = performance.now();
      const curX = x.get();
      const curY = y.get();
      const dt = Math.max((now - lastPosRef.current.time) / 1000, 0.05);
      const dist = Math.hypot(curX - lastPosRef.current.x, curY - lastPosRef.current.y);
      const speed = dist / dt;
      lastPosRef.current = { x: curX, y: curY, time: now };

      // Fast movement trail indicator (only updates React state on tier boundary)
      const fastNow = speed >= 85 || isDragging;
      setIsMovingFast((prev) => (prev !== fastNow ? fastNow : prev));

      // Dragging: Smooth cyan-to-magenta shift without abrupt flashing
      if (isDragging) {
        hueRef.current = (hueRef.current + 16) % 360;
        const t = (Math.sin((hueRef.current * Math.PI) / 180) + 1) / 2;
        if (t > 0.5) {
          applyChameleonVars('#22d3ee', '#ec4899', settings.glowIntensity);
        } else {
          applyChameleonVars('#ec4899', '#22d3ee', settings.glowIntensity);
        }
        return;
      }

      // Dancing or Rainbow Mode: Smooth rainbow hue cycling
      if (cuteQuirk === 'dance' || settings.colorMode === 'rainbow') {
        hueRef.current = (hueRef.current + 18) % 360;
        const primary = `hsl(${hueRef.current}, 88%, 70%)`;
        const secondary = `hsl(${(hueRef.current + 45) % 360}, 85%, 64%)`;
        applyChameleonVars(primary, secondary, settings.glowIntensity);
        return;
      }

      // Speed-Based Auto Mode
      if (speed >= 180) {
        // Fast movement: Orange and pink
        applyChameleonVars('#fb923c', '#ec4899', settings.glowIntensity);
      } else if (speed >= 75) {
        // Medium movement: Purple
        applyChameleonVars('#c084fc', '#a855f7', settings.glowIntensity);
      } else if (speed >= 18) {
        // Slow movement: Cyan
        applyChameleonVars('#22d3ee', '#06b6d4', settings.glowIntensity);
      } else {
        // Idle: Soft purple or latest destination complementary palette
        const p = destinationPaletteRef.current;
        applyChameleonVars(p.eye, p.accent, settings.glowIntensity);
      }
    }, 200);

    return () => window.clearInterval(interval);
  }, [
    settings.enabled,
    settings.colorMode,
    settings.fixedColorHex,
    settings.glowIntensity,
    companionMood,
    isDragging,
    cuteQuirk,
    isPaused,
    theme.secondaryHex,
    theme.accentHex,
    x,
    y,
  ]);

  const effectiveMovingFast =
    isMovingFast &&
    settings.enabled &&
    !isPaused &&
    companionMood !== 'sleeping' &&
    companionMood !== 'listening' &&
    companionMood !== 'speaking';

  return {
    isMovingFast: effectiveMovingFast,
    pickDestinationPalette,
  };
}
