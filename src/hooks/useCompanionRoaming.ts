import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { useMotionValue, useSpring, useTransform } from 'framer-motion';
import type { CompanionMood, CuteQuirk, MovementMode } from '../types/agentx';

interface UseCompanionRoamingOptions {
  movementMode: MovementMode;
  isBusyOrSplit: boolean;
  isUserInteracting: boolean;
  isSleeping: boolean;
  isPaused: boolean;
  isHoveringRobot?: boolean;
  anchorRef?: RefObject<HTMLDivElement | null>;
  onQuirk: (quirk: CuteQuirk) => void;
  onMoodHint: (mood: CompanionMood) => void;
  onDestination?: () => void;
}

const COMFORT_DISTANCE = 115;
const INACTIVITY_ROAM_DELAY_MS = 10000;

function getSafeBounds(): { maxX: number; minY: number; maxY: number } {
  if (typeof window === 'undefined') {
    return { maxX: 140, minY: 0, maxY: 36 };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (w < 640) {
    return { maxX: 48, minY: 0, maxY: 20 };
  }
  if (w < 1024) {
    return { maxX: 110, minY: 0, maxY: 28 };
  }
  const maxX = Math.min(240, Math.round(w * 0.18));
  // Keep minY >= -6 so the floating robot and antenna never overlap the greeting above it
  const minY = h <= 780 ? 0 : -6;
  const maxY = h <= 780 ? 28 : 42;
  return { maxX, minY, maxY };
}

export function useCompanionRoaming(options: UseCompanionRoamingOptions) {
  const {
    movementMode,
    isBusyOrSplit,
    isUserInteracting,
    isSleeping,
    isPaused,
    isHoveringRobot = false,
    anchorRef,
    onQuirk,
    onMoodHint,
    onDestination,
  } = options;

  const [isDragging, setIsDragging] = useState(false);

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const rawTilt = useMotionValue(0);

  // Smooth natural acceleration & deceleration (stiffness: 75, damping: 20, mass: 0.9)
  const x = useSpring(rawX, { stiffness: 75, damping: 20, mass: 0.9 });
  const y = useSpring(rawY, { stiffness: 75, damping: 20, mass: 0.9 });
  const dragTilt = useSpring(rawTilt, { stiffness: 120, damping: 18, mass: 0.8 });

  // Realistic 2.5D depth scaling: smaller toward back (-Y), larger toward foreground (+Y)
  const depthScale = useTransform(y, [-12, 0, 48], [0.94, 1, 1.07]);

  const roamTimerRef = useRef<number | null>(null);
  const quirkTimerRef = useRef<number | null>(null);
  const tiltTimerRef = useRef<number | null>(null);
  const inactivityTimerRef = useRef<number | null>(null);
  const isHoveringRef = useRef(isHoveringRobot);
  const lastTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const callbacksRef = useRef({ onQuirk, onMoodHint, onDestination });

  useEffect(() => {
    isHoveringRef.current = isHoveringRobot;
  }, [isHoveringRobot]);

  useEffect(() => {
    callbacksRef.current = { onQuirk, onMoodHint, onDestination };
  }, [onQuirk, onMoodHint, onDestination]);

  const clearTimers = useCallback(() => {
    if (roamTimerRef.current !== null) {
      window.clearTimeout(roamTimerRef.current);
      roamTimerRef.current = null;
    }
    if (quirkTimerRef.current !== null) {
      window.clearTimeout(quirkTimerRef.current);
      quirkTimerRef.current = null;
    }
    if (tiltTimerRef.current !== null) {
      window.clearTimeout(tiltTimerRef.current);
      tiltTimerRef.current = null;
    }
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
  }, []);

  const resetPosition = useCallback(() => {
    rawX.set(0);
    rawY.set(0);
    rawTilt.set(0);
    lastTargetRef.current = { x: 0, y: 0 };
  }, [rawX, rawY, rawTilt]);

  // Return to center home when Calm, Split Workspace, or User Speaking/Typing
  useEffect(() => {
    if (movementMode === 'calm' || isBusyOrSplit || isUserInteracting) {
      clearTimers();
      rawX.set(0);
      rawY.set(0);
      rawTilt.set(0);
    }
  }, [movementMode, isBusyOrSplit, isUserInteracting, clearTimers, rawX, rawY, rawTilt]);

  const performRoamHop = useCallback(() => {
    const bounds = getSafeBounds();
    let nextX = (Math.random() * 2 - 1) * bounds.maxX;
    let nextY = bounds.minY + Math.random() * (bounds.maxY - bounds.minY);

    if (Math.abs(nextX - lastTargetRef.current.x) < 35) {
      nextX = lastTargetRef.current.x > 0 ? -bounds.maxX * 0.65 : bounds.maxX * 0.65;
    }

    const tiltDir = nextX > lastTargetRef.current.x ? 5 : -5;
    rawTilt.set(tiltDir);
    rawX.set(nextX);
    rawY.set(nextY);
    lastTargetRef.current = { x: nextX, y: nextY };
    callbacksRef.current.onDestination?.();

    if (tiltTimerRef.current !== null) {
      window.clearTimeout(tiltTimerRef.current);
    }
    tiltTimerRef.current = window.setTimeout(() => rawTilt.set(0), 900);

    const roll = Math.random();
    if (roll < 0.25) {
      callbacksRef.current.onQuirk('wave');
    } else if (roll < 0.42) {
      callbacksRef.current.onQuirk('spin');
    } else if (roll < 0.56) {
      callbacksRef.current.onQuirk('dance');
    } else if (roll < 0.75) {
      callbacksRef.current.onMoodHint('curious');
    }

    if (quirkTimerRef.current !== null) {
      window.clearTimeout(quirkTimerRef.current);
    }
    quirkTimerRef.current = window.setTimeout(() => {
      callbacksRef.current.onQuirk('none');
    }, 1600);
  }, [rawTilt, rawX, rawY]);

  // Autonomous roaming loop (Playful, Free Roam, and Follow Me after 10s inactivity)
  useEffect(() => {
    const canMove =
      movementMode !== 'calm' &&
      !isBusyOrSplit &&
      !isUserInteracting &&
      !isDragging &&
      !isSleeping &&
      !isPaused;

    if (!canMove) {
      clearTimers();
      return;
    }

    const scheduleNextHop = (initialDelayMs?: number) => {
      const minDelay = movementMode === 'free-roam' ? 5000 : 8500;
      const maxDelay = movementMode === 'free-roam' ? 9000 : 15000;
      const delay = initialDelayMs ?? minDelay + Math.random() * (maxDelay - minDelay);

      roamTimerRef.current = window.setTimeout(() => {
        performRoamHop();
        scheduleNextHop();
      }, delay);
    };

    if (movementMode !== 'follow-me') {
      scheduleNextHop();
      return () => clearTimers();
    }

    // Follow Me mode: track cursor smoothly, then roam after 10s of inactivity
    const startInactivityTimer = () => {
      if (inactivityTimerRef.current !== null) {
        window.clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = window.setTimeout(() => {
        performRoamHop();
        scheduleNextHop();
      }, INACTIVITY_ROAM_DELAY_MS);
    };

    startInactivityTimer();

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || isHoveringRef.current) {
        return;
      }

      // Cancel pending autonomous roaming immediately when cursor moves
      if (roamTimerRef.current !== null) {
        window.clearTimeout(roamTimerRef.current);
        roamTimerRef.current = null;
      }
      startInactivityTimer();

      const bounds = getSafeBounds();
      const rect = anchorRef?.current?.getBoundingClientRect();
      const cx = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
      const cy = rect ? rect.top + rect.height / 2 : window.innerHeight * 0.46;

      const curVx = cx + rawX.get();
      const curVy = cy + rawY.get();
      const rx = curVx - e.clientX;
      const ry = curVy - e.clientY;
      const dCursor = Math.hypot(rx, ry);

      if (dCursor <= COMFORT_DISTANCE) {
        return;
      }

      const ux = rx / dCursor;
      const uy = ry / dCursor;
      const desiredX = e.clientX - cx + ux * COMFORT_DISTANCE;
      const desiredY = e.clientY - cy + uy * COMFORT_DISTANCE;

      const clampedX = Math.max(-bounds.maxX, Math.min(bounds.maxX, desiredX));
      const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY, desiredY));

      const deltaX = clampedX - rawX.get();
      rawTilt.set(Math.max(-8, Math.min(8, deltaX * 0.08)));
      rawX.set(clampedX);
      rawY.set(clampedY);
      lastTargetRef.current = { x: clampedX, y: clampedY };

      if (tiltTimerRef.current !== null) {
        window.clearTimeout(tiltTimerRef.current);
      }
      tiltTimerRef.current = window.setTimeout(() => {
        rawTilt.set(0);
      }, 260);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      clearTimers();
    };
  }, [
    movementMode,
    isBusyOrSplit,
    isUserInteracting,
    isDragging,
    isSleeping,
    isPaused,
    anchorRef,
    clearTimers,
    performRoamHop,
    rawX,
    rawY,
    rawTilt,
  ]);

  const handleDragStart = useCallback(() => {
    setIsDragging(true);
    clearTimers();
  }, [clearTimers]);

  const handleDrag = useCallback(
    (offsetX: number, offsetY: number, velocityX: number) => {
      const bounds = getSafeBounds();
      const clampedX = Math.max(-bounds.maxX * 1.2, Math.min(bounds.maxX * 1.2, offsetX));
      const clampedY = Math.max(bounds.minY, Math.min(bounds.maxY * 1.15, offsetY));
      rawX.set(clampedX);
      rawY.set(clampedY);
      rawTilt.set(Math.max(-14, Math.min(14, velocityX * 0.025)));
    },
    [rawX, rawY, rawTilt]
  );

  const handleDragEnd = useCallback(() => {
    rawTilt.set(0);
    setIsDragging(false);
    lastTargetRef.current = { x: rawX.get(), y: rawY.get() };
  }, [rawTilt, rawX, rawY]);

  return {
    x,
    y,
    depthScale,
    dragTilt,
    isDragging,
    resetPosition,
    handleDragStart,
    handleDrag,
    handleDragEnd,
  };
}
