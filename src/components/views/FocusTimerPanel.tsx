import React, { useEffect, useState } from 'react';
import { Bell, BellOff, Pause, Play, RotateCcw, Timer } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

function playGentleChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.25);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.65);
  } catch {
    // Ignore if audio context is blocked
  }
}

export const FocusTimerPanel: React.FC = () => {
  const { theme, studentProfile, triggerDemoState } = useAgentX();

  const [mode, setMode] = useState<'focus' | 'break' | 'custom'>('focus');
  const [customMinutes, setCustomMinutes] = useState(15);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [encouragement, setEncouragement] = useState<string>(
    'Ready for a calm, distraction-free study block.'
  );

  const totalSeconds =
    mode === 'focus' ? 25 * 60 : mode === 'break' ? 5 * 60 : Math.max(1, customMinutes) * 60;

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setRunning(false);
          if (soundEnabled) playGentleChime();
          triggerDemoState('success');
          const nick = studentProfile.nickname || 'friend';
          setEncouragement(
            mode === 'break'
              ? `Break complete, ${nick}! Ready to dive back in.`
              : `Awesome focus session, ${nick}! Take a well-earned breather.`
          );
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running, soundEnabled, mode, studentProfile.nickname, triggerDemoState]);

  const selectMode = (next: 'focus' | 'break' | 'custom', mins?: number) => {
    setRunning(false);
    setMode(next);
    const targetMins =
      next === 'focus' ? 25 : next === 'break' ? 5 : Math.max(1, mins ?? customMinutes);
    setSecondsLeft(targetMins * 60);
    setEncouragement(
      next === 'break'
        ? 'Stretch, hydrate, and rest your eyes.'
        : 'Deep focus timer armed. You’ve got this!'
    );
  };

  const handleStartPause = () => {
    if (!running && secondsLeft === 0) {
      setSecondsLeft(totalSeconds);
    }
    const next = !running;
    setRunning(next);
    if (next) {
      triggerDemoState('happy');
      setEncouragement(
        `Focus mode active${studentProfile.nickname ? `, ${studentProfile.nickname}` : ''}. Stay in flow!`
      );
    }
  };

  const handleReset = () => {
    setRunning(false);
    setSecondsLeft(totalSeconds);
    setEncouragement('Timer reset. Start whenever you are ready.');
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const progressPct = totalSeconds > 0 ? ((totalSeconds - secondsLeft) / totalSeconds) * 100 : 0;

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Timer className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="text-sm font-medium text-white">Student Focus Mode (Pomodoro)</h2>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          aria-label={soundEnabled ? 'Mute completion chime' : 'Enable completion chime'}
          className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs text-slate-300 hover:text-white"
        >
          {soundEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
          <span>{soundEnabled ? 'Chime On' : 'Chime Off'}</span>
        </button>
      </div>

      {/* Mode Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => selectMode('focus')}
          className={`rounded-full px-3 py-1.5 text-xs font-medium ${
            mode === 'focus' ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-slate-400'
          }`}
        >
          25m Focus
        </button>
        <button
          type="button"
          onClick={() => selectMode('break')}
          className={`rounded-full px-3 py-1.5 text-xs font-medium ${
            mode === 'break' ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-slate-400'
          }`}
        >
          5m Break
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => selectMode('custom')}
            className={`rounded-full px-3 py-1.5 text-xs font-medium ${
              mode === 'custom' ? 'bg-white/15 text-white' : 'bg-white/[0.04] text-slate-400'
            }`}
          >
            Custom
          </button>
          {mode === 'custom' && (
            <input
              type="number"
              min={1}
              max={120}
              value={customMinutes}
              onChange={(e) => {
                const val = Math.max(1, Math.min(120, Number(e.target.value) || 1));
                setCustomMinutes(val);
                selectMode('custom', val);
              }}
              aria-label="Custom minutes"
              className="w-16 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-xs text-white focus:outline-none"
            />
          )}
        </div>
      </div>

      {/* Timer Display & Progress Bar */}
      <div className="space-y-3 rounded-2xl border border-white/[0.07] bg-black/30 p-5 text-center">
        <div className="font-mono-tech text-4xl font-semibold tracking-wider text-white sm:text-5xl">
          {mm}:{ss}
        </div>
        <div className="mx-auto h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${progressPct}%`,
              background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          />
        </div>
        <p className="text-xs text-slate-300">{encouragement}</p>
      </div>

      {/* Controls */}
      <div className="flex items-center justify-center gap-2.5">
        <button
          type="button"
          onClick={handleStartPause}
          className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white"
          style={{
            background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
          }}
        >
          {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
          <span>{running ? 'Pause' : 'Start Focus'}</span>
        </button>

        <button
          type="button"
          onClick={handleReset}
          className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset</span>
        </button>
      </div>
    </div>
  );
};
