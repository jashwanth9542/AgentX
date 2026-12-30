import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, BellRing, Check, Clock, RefreshCw, X } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

export const ReminderToast: React.FC = () => {
  const {
    reminders,
    studyTasks,
    updateStudyTask,
    deleteStudyTask,
    setPlanMyDayOpen,
    setCompanionMood,
  } = useAgentX();
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const {
    activeReminder,
    activeFollowUp,
    snoozeReminder,
    completeTaskOrAdvanceRecurring,
    dismissReminder,
    dismissFollowUp,
    notificationPermission,
    requestNotificationPermission,
  } = reminders;

  return (
    <div className="pointer-events-none fixed right-4 bottom-24 z-50 flex w-80 max-w-[92vw] flex-col gap-2.5 sm:right-6">
      <AnimatePresence>
        {activeReminder && (
          <motion.div
            key={activeReminder.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="glass-panel pointer-events-auto space-y-2.5 rounded-2xl border border-amber-400/35 bg-[#12101d]/90 p-3.5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
                <BellRing className="h-4 w-4 shrink-0" />
                <span>
                  Reminder {activeReminder.isDemo ? '· Demo' : ''} ({activeReminder.scheduledTime})
                </span>
              </div>
              <button
                type="button"
                onClick={dismissReminder}
                aria-label="Dismiss reminder"
                className="rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-100">
              {activeReminder.prompt}
            </p>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const t = studyTasks.find((x) => x.id === activeReminder.taskId);
                  if (t) completeTaskOrAdvanceRecurring(t);
                  else dismissReminder();
                  setCompanionMood('celebrating');
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35"
              >
                <Check className="h-3 w-3" />
                Complete
              </button>
              {[5, 10, 15, 30].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => snoozeReminder(activeReminder.taskId, mins)}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[11px] text-slate-200 hover:bg-white/20"
                >
                  <Clock className="h-3 w-3" />
                  +{mins}m
                </button>
              ))}
              {confirmDeleteId === activeReminder.taskId ? (
                <button
                  type="button"
                  onClick={() => {
                    deleteStudyTask(activeReminder.taskId);
                    setConfirmDeleteId(null);
                    dismissReminder();
                  }}
                  className="rounded-lg bg-rose-500/35 px-2 py-1 text-[11px] font-semibold text-rose-100"
                >
                  Confirm Delete
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(activeReminder.taskId)}
                  className="rounded-lg bg-white/10 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-500/20"
                >
                  Delete
                </button>
              )}
            </div>
            <p className="text-[10px] text-slate-400">
              Browser-only alarms may not run when the browser is closed or suspended.
            </p>

            {notificationPermission === 'default' && (
              <button
                type="button"
                onClick={() => void requestNotificationPermission()}
                className="inline-flex items-center gap-1 text-[10px] text-slate-400 underline hover:text-slate-200"
              >
                <Bell className="h-3 w-3" />
                Enable browser notifications (active tab only)
              </button>
            )}
          </motion.div>
        )}

        {activeFollowUp && (
          <motion.div
            key={activeFollowUp.id}
            initial={{ opacity: 0, y: 12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="glass-panel pointer-events-auto space-y-2.5 rounded-2xl border border-cyan-400/35 bg-[#0e1320]/90 p-3.5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-cyan-200">
                <RefreshCw className="h-4 w-4 shrink-0" />
                <span>Follow-Up {activeFollowUp.isDemo ? '· Demo' : ''}</span>
              </div>
              <button
                type="button"
                onClick={dismissFollowUp}
                aria-label="Dismiss follow-up"
                className="rounded p-0.5 text-slate-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            <p className="text-xs leading-relaxed text-slate-100">
              {activeFollowUp.prompt}
            </p>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setPlanMyDayOpen(true);
                  dismissFollowUp();
                }}
                className="rounded-lg bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
              >
                Move / Replan
              </button>
              <button
                type="button"
                onClick={() => {
                  updateStudyTask(activeFollowUp.taskId, { completed: true });
                  dismissFollowUp();
                  setCompanionMood('celebrating');
                }}
                className="rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35"
              >
                Mark Done
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
