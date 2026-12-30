import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CalendarCheck2, Clock, X } from 'lucide-react';
import { loadAutopilotData } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';

export const StudioClockAndBriefing: React.FC = () => {
  const { theme, memories, memoryEnabled, setActiveNav } = useAgentX();
  const [now, setNow] = useState(() => new Date());
  const [briefingOpen, setBriefingOpen] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const tasks = loadAutopilotData().tasks;
  const pendingTasks = tasks.filter((t) => !t.completed);
  const activeMemories = memoryEnabled ? memories.filter((m) => m.enabled) : [];

  return (
    <div className="relative flex items-center gap-2">
      {/* Functional Digital Clock */}
      <div className="hidden items-center gap-2 rounded-full border border-white/10 bg-black/45 px-3 py-1 text-xs text-slate-200 backdrop-blur-md sm:inline-flex">
        <Clock className="h-3 w-3" style={{ color: theme.secondaryHex }} />
        <span className="font-mono-tech font-medium text-white">{timeStr}</span>
        <span className="text-[11px] text-slate-400">{dateStr}</span>
      </div>

      {/* Optional Daily Academic Briefing */}
      <button
        type="button"
        onClick={() => setBriefingOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/45 px-3 py-1 text-xs text-slate-200 backdrop-blur-md transition-colors hover:bg-black/65 hover:text-white"
      >
        <CalendarCheck2 className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
        <span className="hidden md:inline">Briefing</span>
      </button>

      <AnimatePresence>
        {briefingOpen && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setBriefingOpen(false)}
            />
            <motion.div
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.97 }}
              className="glass-panel absolute top-10 left-0 z-40 w-72 space-y-3 rounded-2xl p-4 text-left"
            >
              <div className="flex items-center justify-between">
                <span className="font-display text-xs font-semibold text-white">
                  Daily Academic Briefing
                </span>
                <button
                  type="button"
                  onClick={() => setBriefingOpen(false)}
                  aria-label="Close briefing"
                  className="rounded p-0.5 text-slate-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="space-y-1.5 text-xs">
                <p className="text-slate-300">
                  <strong className="text-white">{pendingTasks.length}</strong> pending{' '}
                  {pendingTasks.length === 1 ? 'task' : 'tasks'} in Study Planner
                </p>
                {pendingTasks.slice(0, 2).map((t) => (
                  <div
                    key={t.id}
                    className="rounded-lg bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-slate-200"
                  >
                    {t.title} · <span className="text-slate-400">{t.deadline}</span>
                  </div>
                ))}
                <p className="pt-1 text-[11px] text-slate-400">
                  Active local memories: {activeMemories.length}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setBriefingOpen(false);
                  setActiveNav('student-autopilot');
                }}
                className="w-full rounded-xl bg-white/10 py-1.5 text-xs font-medium text-white hover:bg-white/20"
              >
                Open Student Autopilot
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};
