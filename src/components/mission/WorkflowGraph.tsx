import React, { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CircleDashed,
  Loader2,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { ExecutionStep, StageStatus } from '../../types/mission';

const STAGE_LABELS: Record<ExecutionStep['stage'], string> = {
  understand: 'Understand',
  plan: 'Plan',
  execute: 'Execute',
  verify: 'Verify',
  deliver: 'Deliver',
};

function getStatusColor(status: StageStatus, accentHex: string, secondaryHex: string) {
  switch (status) {
    case 'completed':
      return '#10b981';
    case 'running':
      return secondaryHex;
    case 'awaiting_approval':
      return '#f59e0b';
    case 'failed':
      return '#f43f5e';
    case 'cancelled':
      return '#64748b';
    default:
      return accentHex;
  }
}

export const WorkflowGraph: React.FC<{ steps: ExecutionStep[] }> = ({ steps }) => {
  const { theme } = useAgentX();
  const prefersReducedMotion = useReducedMotion();
  const [expandedId, setExpandedId] = useState<string | null>(null);

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-white">
          Autonomous Execution Workflow
        </h2>
        <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
          Understand → Plan → Execute → Verify → Deliver
        </span>
      </div>

      {/* Horizontal Node Graph */}
      <div className="relative flex flex-col gap-3 md:flex-row md:items-center md:justify-between md:gap-0">
        {steps.map((step, index) => {
          const color = getStatusColor(step.status, theme.accentHex, theme.secondaryHex);
          const isRunning = step.status === 'running';
          const isDone = step.status === 'completed';
          const isExpanded = expandedId === step.id;

          return (
            <React.Fragment key={step.id}>
              {/* Node Card */}
              <button
                type="button"
                onClick={() => setExpandedId(isExpanded ? null : step.id)}
                className="group relative flex flex-1 flex-col items-start gap-1.5 rounded-xl border bg-black/30 p-3 text-left transition-all hover:bg-white/[0.04] md:max-w-[175px]"
                style={{
                  borderColor:
                    step.status === 'pending'
                      ? 'rgba(255,255,255,0.08)'
                      : color,
                  boxShadow:
                    isRunning || step.status === 'awaiting_approval'
                      ? `0 0 20px -6px ${color}`
                      : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="text-[11px] font-semibold text-white">
                    {STAGE_LABELS[step.stage]}
                  </span>
                  {isDone ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  ) : isRunning ? (
                    <Loader2
                      className={`h-4 w-4 ${prefersReducedMotion ? '' : 'animate-spin'}`}
                      style={{ color }}
                    />
                  ) : step.status === 'awaiting_approval' ? (
                    <ShieldAlert className="h-4 w-4 text-amber-400" />
                  ) : step.status === 'failed' ? (
                    <AlertTriangle className="h-4 w-4 text-rose-400" />
                  ) : step.status === 'cancelled' ? (
                    <XCircle className="h-4 w-4 text-slate-500" />
                  ) : (
                    <CircleDashed className="h-4 w-4 text-slate-500" />
                  )}
                </div>

                <span className="line-clamp-1 text-[11px] text-slate-300">
                  {step.title}
                </span>

                <div className="flex w-full items-center justify-between pt-0.5 text-[10px] text-slate-400">
                  <span className="capitalize">{step.status.replace('_', ' ')}</span>
                  {isExpanded ? (
                    <ChevronUp className="h-3 w-3" />
                  ) : (
                    <ChevronDown className="h-3 w-3" />
                  )}
                </div>
              </button>

              {/* Animated Connector Line */}
              {index < steps.length - 1 && (
                <div className="hidden h-0.5 flex-1 overflow-hidden bg-white/10 md:mx-1.5 md:block">
                  <motion.div
                    className="h-full"
                    initial={{ width: '0%' }}
                    animate={{
                      width: isDone ? '100%' : isRunning ? '65%' : '0%',
                    }}
                    transition={{ duration: 0.45 }}
                    style={{
                      background: `linear-gradient(90deg, ${color}, ${theme.secondaryHex})`,
                    }}
                  />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>

      {/* Expandable Step Details */}
      {expandedId && (
        <div className="rounded-xl border border-white/10 bg-black/35 p-3.5 text-xs">
          {(() => {
            const s = steps.find((st) => st.id === expandedId);
            if (!s) return null;
            return (
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">{s.title}</span>
                  <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
                    Agent: {s.agentRole}
                  </span>
                </div>
                <p className="text-slate-300">{s.details}</p>
                <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-400">
                  <span>
                    Dependencies:{' '}
                    {s.dependencies.length > 0 ? s.dependencies.join(', ') : 'None'}
                  </span>
                  <span>Tools: {s.tools.join(', ')}</span>
                </div>
                {s.output && (
                  <p className="pt-1 text-emerald-300">Output: {s.output}</p>
                )}
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
};
