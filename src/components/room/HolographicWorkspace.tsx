import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Check,
  Download,
  ExternalLink,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  X,
} from 'lucide-react';
import { downloadTextFile } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';

interface HolographicWorkspaceProps {
  onDismiss: () => void;
}

export const HolographicWorkspace: React.FC<HolographicWorkspaceProps> = ({
  onDismiss,
}) => {
  const { theme, missionController, setActiveNav } = useAgentX();
  const {
    mission,
    pauseMission,
    resumeMission,
    cancelMission,
    retryFailedStep,
    resolveApproval,
  } = missionController;

  const [modifying, setModifying] = useState(false);
  const [modifiedText, setModifiedText] = useState('');

  const latestEvent = mission.events[0];

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.32, ease: 'easeOut' }}
      className="pointer-events-auto w-full max-w-md space-y-3 rounded-2xl border border-white/15 bg-[#0a0d19]/82 p-4 text-left shadow-2xl backdrop-blur-xl"
      style={{
        boxShadow: `0 24px 60px rgba(0,0,0,0.65), 0 0 36px -10px rgba(${theme.accentRgb}, 0.35)`,
      }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
            <span className="font-display text-xs font-semibold text-white">
              Holographic Workspace
            </span>
            <span className="font-mono-tech rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-cyan-200 uppercase">
              Demo Mode
            </span>
          </div>
          <p className="mt-1 line-clamp-2 text-xs text-slate-200">
            {mission.objective}
          </p>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveNav('agent-workspace')}
            title="Open Full Mission Control"
            aria-label="Open full Mission Control"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onDismiss}
            title="Close Holographic Workspace"
            aria-label="Close Holographic Workspace"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* 5-Stage Progress */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px] text-slate-300">
          <span className="capitalize">
            Status: <strong className="text-white">{mission.status.replace('_', ' ')}</strong>
          </span>
          <span className="font-mono-tech">{mission.progress}%</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${mission.progress}%`,
              background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          />
        </div>
        <div className="grid grid-cols-5 gap-1 pt-1">
          {mission.plan.steps.map((s) => (
            <div
              key={s.id}
              className={`rounded-md px-1.5 py-1 text-center text-[10px] capitalize ${
                s.status === 'completed'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : s.status === 'running'
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : s.status === 'awaiting_approval'
                  ? 'bg-amber-500/25 text-amber-200'
                  : s.status === 'failed'
                  ? 'bg-rose-500/25 text-rose-200'
                  : 'bg-white/[0.04] text-slate-400'
              }`}
            >
              {s.stage}
            </div>
          ))}
        </div>
      </div>

      {/* Inline Human Approval Gate */}
      {mission.pendingApproval && (
        <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs">
          <div className="flex items-center gap-1.5 font-semibold text-amber-200">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>Approval Required (Simulated)</span>
          </div>
          <p className="text-[11px] text-slate-200">
            {mission.pendingApproval.proposedAction}
          </p>

          {modifying && (
            <input
              type="text"
              value={modifiedText}
              onChange={(e) => setModifiedText(e.target.value)}
              placeholder="Optional time/duration note..."
              className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-[11px] text-white focus:outline-none"
            />
          )}

          <div className="flex flex-wrap gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => resolveApproval('approve')}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/25 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/35"
            >
              <Check className="h-3 w-3" />
              Approve
            </button>
            {!modifying ? (
              <button
                type="button"
                onClick={() => setModifying(true)}
                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20"
              >
                Modify
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  resolveApproval('modify', modifiedText);
                  setModifying(false);
                }}
                className="rounded-lg bg-amber-500/30 px-2.5 py-1 text-[11px] text-amber-100"
              >
                Save &amp; Approve
              </button>
            )}
            <button
              type="button"
              onClick={() => resolveApproval('reject')}
              className="rounded-lg bg-rose-500/20 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/30"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {/* Latest Tool Activity */}
      {latestEvent && (
        <div className="rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2 text-[11px]">
          <div className="flex items-center justify-between text-[10px] text-slate-400">
            <span className="font-mono-tech uppercase">{latestEvent.type.replace('_', ' ')}</span>
            <span className="font-mono-tech">{latestEvent.timestamp}</span>
          </div>
          <p className="mt-0.5 text-slate-200">{latestEvent.summary}</p>
        </div>
      )}

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        {mission.status === 'running' && (
          <button
            type="button"
            onClick={pauseMission}
            className="glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200"
          >
            <Pause className="h-3 w-3" /> Pause
          </button>
        )}
        {mission.status === 'paused' && (
          <button
            type="button"
            onClick={resumeMission}
            className="glass-pill inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] text-emerald-200"
          >
            <Play className="h-3 w-3" /> Resume
          </button>
        )}
        {mission.status === 'failed' && (
          <button
            type="button"
            onClick={retryFailedStep}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-500/25 px-2.5 py-1.5 text-[11px] text-amber-200"
          >
            <RotateCcw className="h-3 w-3" /> Retry
          </button>
        )}
        {(mission.status === 'running' ||
          mission.status === 'paused' ||
          mission.status === 'awaiting_approval') && (
          <button
            type="button"
            onClick={cancelMission}
            className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2.5 py-1.5 text-[11px] text-rose-200"
          >
            <Square className="h-3 w-3" /> Cancel
          </button>
        )}
      </div>

      {/* Generated Artifacts (when Completed) */}
      {mission.artifacts.length > 0 && (
        <div className="space-y-1.5 border-t border-white/10 pt-2">
          <p className="text-[11px] font-medium text-emerald-300">
            Generated Study Pack (Simulated Demo)
          </p>
          <div className="flex flex-wrap gap-1.5">
            {mission.artifacts.slice(0, 3).map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() =>
                  downloadTextFile(
                    `${art.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${art.format}`,
                    art.content,
                    art.format === 'md' ? 'text/markdown' : 'text/plain'
                  )
                }
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.06] px-2.5 py-1 text-[10px] text-slate-200 hover:bg-white/15"
              >
                <Download className="h-3 w-3" />
                <span className="max-w-[130px] truncate">{art.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};
