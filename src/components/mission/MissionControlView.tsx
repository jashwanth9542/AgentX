import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Pause,
  Play,
  RotateCcw,
  Square,
  Wrench,
} from 'lucide-react';
import { DEMO_MISSION_OBJECTIVE } from '../../services/executionService';
import { useAgentX } from '../../state/AgentXContext';
import { AgentModulesGrid } from './AgentModulesGrid';
import { ApprovalModal } from './ApprovalModal';
import { ExecutionTimeline } from './ExecutionTimeline';
import { ResultsWorkspace } from './ResultsWorkspace';
import { WorkflowGraph } from './WorkflowGraph';

export const MissionControlView: React.FC = () => {
  const {
    theme,
    pendingMissionObjective,
    clearPendingMissionObjective,
    missionController,
  } = useAgentX();
  const {
    mission,
    simulateFailureOnce,
    setSimulateFailureOnce,
    startDemoMission,
    pauseMission,
    resumeMission,
    cancelMission,
    retryFailedStep,
    resolveApproval,
  } = missionController;

  const [objectiveInput, setObjectiveInput] = useState(DEMO_MISSION_OBJECTIVE);

  useEffect(() => {
    if (pendingMissionObjective) {
      setObjectiveInput(pendingMissionObjective);
      startDemoMission(pendingMissionObjective);
      clearPendingMissionObjective();
    }
  }, [pendingMissionObjective, startDemoMission, clearPendingMissionObjective]);

  const mm = String(Math.floor(mission.elapsedSeconds / 60)).padStart(2, '0');
  const ss = String(mission.elapsedSeconds % 60).padStart(2, '0');

  const currentStep = mission.plan.steps.find(
    (s) => s.id === mission.currentStepId
  );

  return (
    <div className="space-y-5">
      {/* Mission Control Header & Telemetry */}
      <div className="glass-panel space-y-4 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono-tech rounded-md border border-white/15 bg-white/[0.05] px-2 py-0.5 text-[11px] text-slate-300">
              {mission.id}
            </span>
            <span className="font-mono-tech rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] text-cyan-200 uppercase">
              Demo Mission · Simulated Execution
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-300">
            <span className="inline-flex items-center gap-1 font-mono-tech">
              <Clock className="h-3.5 w-3.5 text-slate-400" />
              {mm}:{ss}
            </span>
            <span className="font-mono-tech font-semibold text-white">
              {mission.progress}%
            </span>
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] capitalize text-white">
              {mission.status.replace('_', ' ')}
            </span>
          </div>
        </div>

        {/* Objective Input */}
        <div className="space-y-1.5">
          <label className="block text-[11px] font-medium text-slate-400">
            Mission Objective
          </label>
          <input
            type="text"
            value={objectiveInput}
            onChange={(e) => setObjectiveInput(e.target.value)}
            className="w-full rounded-xl border border-white/10 bg-black/35 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
        </div>

        {/* Progress Bar */}
        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
          <div
            className="h-full transition-all duration-500"
            style={{
              width: `${mission.progress}%`,
              background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          />
        </div>

        {/* Controls + Current Step & Tools */}
        <div className="flex flex-col justify-between gap-3 pt-1 lg:flex-row lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => startDemoMission(objectiveInput)}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{
                background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            >
              <Play className="h-3.5 w-3.5" />
              <span>
                {mission.status === 'idle' ||
                mission.status === 'completed' ||
                mission.status === 'cancelled'
                  ? 'Start Demo Mission'
                  : 'Restart Demo'}
              </span>
            </button>

            {mission.status === 'running' && (
              <button
                type="button"
                onClick={pauseMission}
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            )}

            {mission.status === 'paused' && (
              <button
                type="button"
                onClick={resumeMission}
                className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium text-emerald-200 hover:text-white"
              >
                <Play className="h-3.5 w-3.5" />
                <span>Resume</span>
              </button>
            )}

            {mission.status === 'failed' && (
              <button
                type="button"
                onClick={retryFailedStep}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/25 px-3.5 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/35"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Retry Failed Step</span>
              </button>
            )}

            {(mission.status === 'running' ||
              mission.status === 'paused' ||
              mission.status === 'awaiting_approval') && (
              <button
                type="button"
                onClick={cancelMission}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/15 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/25"
              >
                <Square className="h-3.5 w-3.5" />
                <span>Cancel</span>
              </button>
            )}
          </div>

          {/* Optional Simulated Failure Toggle for Retry Testing */}
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-400">
            <input
              type="checkbox"
              checked={simulateFailureOnce}
              onChange={(e) => setSimulateFailureOnce(e.target.checked)}
              className="accent-amber-400"
            />
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            <span>Simulate step failure (for Retry test)</span>
          </label>
        </div>

        {/* Current Step & Available Tools */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-xs text-slate-400">
          <div>
            Current Step:{' '}
            <span className="text-slate-200">
              {currentStep ? currentStep.title : mission.status === 'completed' ? 'All steps completed' : 'Idle'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Wrench className="h-3.5 w-3.5 text-slate-400" />
            {mission.availableTools.map((t) => (
              <span
                key={t.id}
                className="rounded-md border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-slate-300"
              >
                {t.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* 5-Stage Visual Execution Workflow */}
      <WorkflowGraph steps={mission.plan.steps} />

      {/* Specialized Agent Modules */}
      <AgentModulesGrid agents={mission.agents} />

      {/* Transparent Execution Timeline */}
      <ExecutionTimeline events={mission.events} />

      {/* Results Workspace */}
      <ResultsWorkspace artifacts={mission.artifacts} />

      {/* Human Approval Modal */}
      <ApprovalModal
        request={mission.pendingApproval}
        onResolve={resolveApproval}
      />
    </div>
  );
};
