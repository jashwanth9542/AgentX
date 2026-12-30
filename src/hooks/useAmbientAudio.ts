import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Procedural Web Audio Ambient Sound Hook (Disabled by Default)
 * --------------------------------------------------------------
 * Generates a subtle, warm low-volume ambient pad using Web Audio API.
 * Zero external audio files, zero paid APIs.
 */
export function useAmbientAudio() {
  const [isAmbientPlaying, setIsAmbientPlaying] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);

  const stopAmbient = useCallback(() => {
    if (ctxRef.current) {
      try {
        void ctxRef.current.close();
      } catch {
        // ignore
      }
      ctxRef.current = null;
      gainRef.current = null;
    }
    setIsAmbientPlaying(false);
  }, []);

  const startAmbient = useCallback(() => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, ctx.currentTime);
      masterGain.gain.exponentialRampToValueAtTime(0.024, ctx.currentTime + 1.2);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(320, ctx.currentTime);

      // Gentle warm fifth chord (A2 + E3)
      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(110, ctx.currentTime);

      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(164.81, ctx.currentTime);

      osc1.connect(filter);
      osc2.connect(filter);
      filter.connect(masterGain);
      masterGain.connect(ctx.destination);

      osc1.start();
      osc2.start();

      ctxRef.current = ctx;
      gainRef.current = masterGain;
      setIsAmbientPlaying(true);
    } catch {
      setIsAmbientPlaying(false);
    }
  }, []);

  const toggleAmbientAudio = useCallback(() => {
    if (isAmbientPlaying) {
      stopAmbient();
    } else {
      startAmbient();
    }
  }, [isAmbientPlaying, startAmbient, stopAmbient]);

  useEffect(() => {
    return () => {
      if (ctxRef.current) {
        try {
          void ctxRef.current.close();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  return {
    isAmbientPlaying,
    toggleAmbientAudio,
    stopAmbient,
  };
}
