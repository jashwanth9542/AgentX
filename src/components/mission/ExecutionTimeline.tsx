import React from 'react';
import { Terminal } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { ExecutionEvent } from '../../types/mission';

const EVENT_BADGE_STYLES: Record<ExecutionEvent['type'], string> = {
  task_created: 'text-slate-300 bg-white/10',
  plan_generated: 'text-violet-300 bg-violet-500/15',
  tool_requested: 'text-cyan-300 bg-cyan-500/15',
  approval_requested: 'text-amber-300 bg-amber-500/20',
  tool_started: 'text-sky-300 bg-sky-500/15',
  tool_completed: 'text-emerald-300 bg-emerald-500/15',
  tool_failed: 'text-rose-300 bg-rose-500/20',
  retry_attempted: 'text-amber-200 bg-amber-500/15',
  result_verified: 'text-emerald-200 bg-emerald-500/20',
  mission_completed: 'text-emerald-300 bg-emerald-500/25',
};

export const ExecutionTimeline: React.FC<{ events: ExecutionEvent[] }> = ({
  events,
}) => {
  const { theme } = useAgentX();

  return (
    <div className="glass-panel space-y-3 rounded-2xl p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Terminal className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-sm font-semibold text-white">
            Transparent Execution Timeline
          </h2>
        </div>
        <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
          SSE-Ready · Simulated
        </span>
      </div>

      {events.length === 0 ? (
        <p className="text-xs text-slate-400">
          Start the Demo Mission above to stream simulated execution events.
        </p>
      ) : (
        <div className="max-h-64 space-y-2 overflow-y-auto pr-1">
          {events.map((evt) => (
            <div
              key={evt.id}
              className="flex flex-col gap-1 rounded-xl border border-white/[0.06] bg-black/30 p-2.5 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`font-mono-tech rounded px-2 py-0.5 text-[10px] uppercase ${EVENT_BADGE_STYLES[evt.type]}`}
                >
                  {evt.type.replace('_', ' ')}
                </span>
                <span className="font-mono-tech text-[10px] text-slate-500">
                  {evt.timestamp}
                </span>
              </div>
              <p className="text-slate-200">{evt.summary}</p>
              {evt.toolResult && (
                <p className="font-mono-tech text-[11px] text-slate-400">
                  Result: {evt.toolResult}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
