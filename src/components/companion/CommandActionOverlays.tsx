import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Bell, Check, ExternalLink, X } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

export const CommandActionOverlays: React.FC = () => {
  const {
    pendingLaunchResult,
    dismissPendingLaunch,
    pendingReminderDraft,
    confirmPendingReminder,
    cancelPendingReminder,
  } = useAgentX();

  return (
    <div className="pointer-events-none fixed bottom-28 left-1/2 z-50 flex w-full max-w-md -translate-x-1/2 flex-col gap-2.5 px-4">
      <AnimatePresence>
        {/* Popup Blocked / Unconfirmed App Launch Fallback */}
        {pendingLaunchResult && (
          <motion.div
            key="launch-fallback"
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="glass-panel pointer-events-auto space-y-3 rounded-2xl border border-cyan-400/40 bg-[#0c111f]/95 p-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-semibold text-white">
                Open {pendingLaunchResult.label}
              </div>
              <button
                type="button"
                onClick={dismissPendingLaunch}
                aria-label="Dismiss open app prompt"
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300">
              Tap below to open {pendingLaunchResult.label} directly:
            </p>
            <a
              href={pendingLaunchResult.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={dismissPendingLaunch}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500/25 px-4 py-3 text-sm font-semibold text-cyan-100 ring-1 ring-cyan-400/50 hover:bg-cyan-500/35"
            >
              <ExternalLink className="h-4 w-4" />
              <span>Open {pendingLaunchResult.label}</span>
            </a>
            <details className="text-[11px] text-slate-400">
              <summary className="cursor-pointer hover:text-slate-200">
                How to allow automatic tabs on localhost in Chrome
              </summary>
              <p className="mt-1 leading-relaxed">
                Click the popup-blocked icon in Chrome&apos;s address bar and select &ldquo;Always allow pop-ups and redirects from localhost&rdquo;.
              </p>
            </details>
          </motion.div>
        )}

        {/* Reminder Confirmation Card */}
        {pendingReminderDraft && (
          <motion.div
            key={pendingReminderDraft.id}
            initial={{ opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.96 }}
            className="glass-panel pointer-events-auto space-y-3 rounded-2xl border border-amber-400/40 bg-[#12101d]/95 p-4 shadow-2xl"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <Bell className="h-4 w-4" />
              <span>
                Confirm Local Reminder{' '}
                {pendingReminderDraft.isTestSeconds ? '· Test Timer' : ''}
              </span>
            </div>

            <p className="text-sm text-white">
              “{pendingReminderDraft.title}” at{' '}
              <strong className="font-mono-tech text-amber-200">
                {pendingReminderDraft.scheduledTime}
              </strong>{' '}
              (in{' '}
              {pendingReminderDraft.isTestSeconds
                ? `${pendingReminderDraft.delaySeconds}s`
                : `${Math.round(pendingReminderDraft.delaySeconds / 60)} min`}
              )
            </p>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={confirmPendingReminder}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/25 px-4 py-2.5 text-sm font-semibold text-emerald-100 hover:bg-emerald-500/35"
              >
                <Check className="h-4 w-4" />
                <span>Confirm &amp; Save</span>
              </button>
              <button
                type="button"
                onClick={cancelPendingReminder}
                className="flex min-h-[48px] items-center justify-center rounded-xl bg-white/10 px-4 py-2.5 text-sm text-slate-200 hover:bg-white/20"
              >
                Cancel
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
