import React from 'react';
import { Bot } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { AgentRole } from '../../types/mission';

export const AgentModulesGrid: React.FC<{ agents: AgentRole[] }> = ({ agents }) => {
  const { theme } = useAgentX();

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-sm font-semibold text-white">
          Specialized Agent Modules
        </h2>
        <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
          Proposed Roles · Simulated Demo
        </span>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {agents.map((agent) => {
          const isRunning = agent.status === 'running';
          const isDone = agent.status === 'completed';

          return (
            <div
              key={agent.id}
              className="glass-panel flex flex-col justify-between gap-2.5 rounded-2xl p-3.5"
              style={{
                borderColor: isRunning
                  ? theme.secondaryHex
                  : isDone
                  ? 'rgba(16,185,129,0.35)'
                  : 'rgba(255,255,255,0.08)',
              }}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                    <Bot className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
                    {agent.name}
                  </span>
                  <span
                    className={`font-mono-tech rounded-full px-2 py-0.5 text-[10px] capitalize ${
                      isDone
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : isRunning
                        ? 'bg-cyan-500/20 text-cyan-200'
                        : agent.status === 'failed'
                        ? 'bg-rose-500/20 text-rose-200'
                        : 'bg-white/[0.05] text-slate-400'
                    }`}
                  >
                    {agent.status.replace('_', ' ')}
                  </span>
                </div>

                <p className="text-[11px] leading-snug text-slate-400">
                  {agent.assignedTask}
                </p>
              </div>

              <div className="space-y-1 border-t border-white/[0.06] pt-2 text-[10px]">
                <div className="text-slate-400">
                  Tools: <span className="text-slate-200">{agent.supportedTools.join(', ')}</span>
                </div>
                <div className="truncate text-slate-300">
                  Output: <span className="text-slate-400">{agent.outputPreview}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
