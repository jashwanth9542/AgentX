import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Clock,
  Plug,
  Target,
  Terminal,
  X,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

const ActivityPanelContent: React.FC<{ onCloseMobile?: () => void }> = ({
  onCloseMobile,
}) => {
  const {
    authSession,
    theme,
    companionMood,
    currentObjective,
    timelineSteps,
    connectedTools,
    activityLogs,
  } = useAgentX();

  const [logsExpanded, setLogsExpanded] = useState(true);

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-sm font-semibold tracking-wide text-white">
            Activity Telemetry
          </h2>
        </div>

        <div className="flex items-center gap-2">
          <span className="font-mono-tech rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 uppercase">
            {authSession?.mode === 'authenticated' ? 'Live Cloud' : 'Guest Offline'}
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close activity drawer"
              className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Agent Status */}
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
        <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
          <span>Agent Status</span>
          <span className="font-mono-tech text-[10px] text-slate-500">
            {authSession?.mode === 'authenticated' ? 'LIVE' : 'OFFLINE'}
          </span>
        </div>
        <div className="flex items-center gap-2.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{
              backgroundColor: theme.secondaryHex,
              boxShadow: `0 0 10px ${theme.secondaryHex}`,
            }}
          />
          <span className="text-sm font-medium text-slate-100 capitalize">
            {companionMood === 'idle'
              ? 'Online · Ambient Idle'
              : companionMood === 'sleeping'
              ? 'Resting · Sleep Mode'
              : `${companionMood} · ${
                  authSession?.mode === 'authenticated' ? 'Live' : 'Offline'
                }`}
          </span>
        </div>
      </div>

      {/* Current Objective */}
      <div className="rounded-xl border border-white/[0.07] bg-white/[0.025] p-3">
        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
          <Target className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
          <span>Current Objective</span>
        </div>
        <p className="text-xs leading-relaxed text-slate-200">{currentObjective}</p>
      </div>

      {/* Task Execution Timeline */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span>Task Execution Timeline</span>
          <span className="font-mono-tech text-[10px] text-slate-500">DEMO</span>
        </div>

        <div className="space-y-2">
          {timelineSteps.map((step) => {
            const isDone = step.status === 'completed';
            const isProgress = step.status === 'in_progress';

            return (
              <div
                key={step.id}
                className="flex items-start gap-2.5 rounded-xl border border-white/[0.05] bg-white/[0.02] p-2.5"
              >
                <div className="mt-0.5 shrink-0">
                  {isDone ? (
                    <CheckCircle2
                      className="h-4 w-4"
                      style={{ color: theme.secondaryHex }}
                    />
                  ) : isProgress ? (
                    <Clock className="h-4 w-4" style={{ color: theme.accentHex }} />
                  ) : (
                    <CircleDashed className="h-4 w-4 text-slate-500" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-xs font-medium text-slate-200">
                      {step.title}
                    </span>
                    <span className="font-mono-tech shrink-0 text-[10px] text-slate-500">
                      {step.timestamp}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate-400">
                    {step.detail}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Connected Tools */}
      <div className="space-y-2">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400">
          <Plug className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
          <span>Connected Tools</span>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          {connectedTools.map((tool) => (
            <div
              key={tool.id}
              className="flex items-center justify-between rounded-lg border border-white/[0.05] bg-white/[0.02] px-2.5 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-slate-200">
                  {tool.name}
                </p>
                <p className="truncate text-[10px] text-slate-500">{tool.category}</p>
              </div>
              <span
                className={`font-mono-tech rounded-full px-2 py-0.5 text-[10px] ${
                  tool.status === 'connected'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-slate-700/40 text-slate-400'
                }`}
              >
                {tool.status === 'connected' ? 'Ready' : 'Phase 2'}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* Expandable Activity Logs */}
      <div className="mt-auto rounded-xl border border-white/[0.07] bg-black/30">
        <button
          type="button"
          onClick={() => setLogsExpanded((prev) => !prev)}
          className="flex w-full items-center justify-between px-3 py-2.5 text-left text-xs font-medium text-slate-300 hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Terminal className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
            <span>Activity Logs</span>
            <span className="font-mono-tech rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-400">
              {activityLogs.length}
            </span>
          </span>
          {logsExpanded ? (
            <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
          )}
        </button>

        <AnimatePresence initial={false}>
          {logsExpanded && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden border-t border-white/[0.06]"
            >
              <div className="max-h-44 space-y-2 overflow-y-auto p-2.5">
                {activityLogs.map((log) => (
                  <div key={log.id} className="space-y-0.5 text-[11px]">
                    <div className="font-mono-tech flex items-center justify-between text-[10px] text-slate-500">
                      <span style={{ color: theme.secondaryHex }}>{log.source}</span>
                      <span>{log.timestamp}</span>
                    </div>
                    <p className="leading-snug text-slate-300">{log.message}</p>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export const RightActivityPanel: React.FC = () => {
  const { isMobileActivityOpen, setMobileActivityOpen } = useAgentX();

  return (
    <AnimatePresence>
      {isMobileActivityOpen && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/55 backdrop-blur-sm"
            onClick={() => setMobileActivityOpen(false)}
          />
          <motion.aside
            initial={{ x: 340 }}
            animate={{ x: 0 }}
            exit={{ x: 340 }}
            transition={{ type: 'spring', stiffness: 360, damping: 34 }}
            className="glass-panel relative z-10 h-full w-80 max-w-[90vw] rounded-l-2xl"
          >
            <ActivityPanelContent
              onCloseMobile={() => setMobileActivityOpen(false)}
            />
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
};
