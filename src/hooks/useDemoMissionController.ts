import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEMO_CALENDAR_APPROVAL,
  DEMO_MISSION_OBJECTIVE,
  DEMO_SAMPLE_ARTIFACTS,
  createInitialDemoMission,
  formatEventTime,
} from '../services/executionService';
import type {
  AgentMission,
  AgentRoleId,
  ExecutionEvent,
  ExecutionEventType,
  StageStatus,
} from '../types/mission';

function makeEvent(
  type: ExecutionEventType,
  summary: string,
  toolResult?: string
): ExecutionEvent {
  return {
    id: `evt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    timestamp: formatEventTime(),
    summary,
    toolResult,
    isSimulated: true,
  };
}

export function useDemoMissionController() {
  const [mission, setMission] = useState<AgentMission>(() =>
    createInitialDemoMission(DEMO_MISSION_OBJECTIVE)
  );
  const [simulateFailureOnce, setSimulateFailureOnce] = useState(false);

  const stageTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const failFlagRef = useRef(simulateFailureOnce);

  useEffect(() => {
    failFlagRef.current = simulateFailureOnce;
  }, [simulateFailureOnce]);

  const clearStageTimer = useCallback(() => {
    if (stageTimerRef.current !== null) {
      window.clearTimeout(stageTimerRef.current);
      stageTimerRef.current = null;
    }
  }, []);

  // Elapsed timer ticks only while mission is actively running
  useEffect(() => {
    if (mission.status !== 'running') {
      if (elapsedTimerRef.current !== null) {
        window.clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
      return;
    }

    elapsedTimerRef.current = window.setInterval(() => {
      setMission((prev) =>
        prev.status === 'running'
          ? { ...prev, elapsedSeconds: prev.elapsedSeconds + 1 }
          : prev
      );
    }, 1000);

    return () => {
      if (elapsedTimerRef.current !== null) {
        window.clearInterval(elapsedTimerRef.current);
        elapsedTimerRef.current = null;
      }
    };
  }, [mission.status]);

  useEffect(() => {
    return () => clearStageTimer();
  }, [clearStageTimer]);

  const updateStepAndAgent = (
    prev: AgentMission,
    stepId: string,
    status: StageStatus,
    agentOutput?: string
  ): AgentMission => {
    const targetStep = prev.plan.steps.find((s) => s.id === stepId);
    const roleId: AgentRoleId | undefined = targetStep?.agentRole;

    return {
      ...prev,
      plan: {
        ...prev.plan,
        steps: prev.plan.steps.map((s) =>
          s.id === stepId ? { ...s, status, output: agentOutput ?? s.output } : s
        ),
      },
      agents: prev.agents.map((a) =>
        a.id === roleId
          ? {
              ...a,
              status,
              outputPreview: agentOutput ?? a.outputPreview,
            }
          : a
      ),
    };
  };

  // Core state-machine advance function
  const runNextTick = useCallback(() => {
    clearStageTimer();

    stageTimerRef.current = window.setTimeout(() => {
      setMission((prev) => {
        if (prev.status !== 'running') return prev;

        const steps = prev.plan.steps;
        const currentIdx = steps.findIndex((s) => s.id === prev.currentStepId);

        // 1. Complete Understand -> Start Plan (and request approval)
        if (prev.currentStepId === 'step-understand') {
          let next = updateStepAndAgent(
            prev,
            'step-understand',
            'completed',
            'Parsed 120-min Python exam scope (Simulated).'
          );
          next = updateStepAndAgent(
            next,
            'step-plan',
            'awaiting_approval',
            'Awaiting human approval for Calendar Event Writer.'
          );
          return {
            ...next,
            status: 'awaiting_approval',
            progress: 25,
            currentStepId: 'step-plan',
            pendingApproval: DEMO_CALENDAR_APPROVAL,
            events: [
              makeEvent(
                'approval_requested',
                'Human approval requested for simulated Calendar Event creation.'
              ),
              makeEvent(
                'plan_generated',
                'Generated 5-stage study plan & 4 time-boxed blocks (120 mins).'
              ),
              ...next.events,
            ],
          };
        }

        // 2. Execute step -> Verify step (or simulate failure if toggle armed)
        if (prev.currentStepId === 'step-execute') {
          if (failFlagRef.current) {
            setSimulateFailureOnce(false);
            const failed = updateStepAndAgent(
              prev,
              'step-execute',
              'failed',
              'Simulated transient error in Study Notes Synthesizer.'
            );
            return {
              ...failed,
              status: 'failed',
              events: [
                makeEvent(
                  'tool_failed',
                  'Simulated tool failure on Study Notes Synthesizer (Demo).',
                  'Click Retry to test recovery.'
                ),
                ...failed.events,
              ],
            };
          }

          let next = updateStepAndAgent(
            prev,
            'step-execute',
            'completed',
            'Generated Python notes, quiz & references (Simulated).'
          );
          next = updateStepAndAgent(
            next,
            'step-verify',
            'running',
            'Auditing 120-min schedule & quiz key...'
          );
          return {
            ...next,
            progress: 70,
            currentStepId: 'step-verify',
            events: [
              makeEvent('tool_started', 'Verification Agent started consistency audit.'),
              makeEvent(
                'tool_completed',
                'Study Agent generated simulated notes & 5-question quiz.',
                '3 artifacts staged'
              ),
              ...next.events,
            ],
          };
        }

        // 3. Verify step -> Deliver step
        if (prev.currentStepId === 'step-verify') {
          let next = updateStepAndAgent(
            prev,
            'step-verify',
            'completed',
            'Verified 30+35+35+20 = 120 mins & 5 quiz answers.'
          );
          next = updateStepAndAgent(
            next,
            'step-deliver',
            'running',
            'Packaging Markdown & text downloads...'
          );
          return {
            ...next,
            progress: 88,
            currentStepId: 'step-deliver',
            events: [
              makeEvent(
                'result_verified',
                'Verification Agent confirmed 120-minute allocation & deliverables.'
              ),
              ...next.events,
            ],
          };
        }

        // 4. Deliver step -> Mission Completed
        if (prev.currentStepId === 'step-deliver' || currentIdx === steps.length - 1) {
          const next = updateStepAndAgent(
            prev,
            'step-deliver',
            'completed',
            'Published 6 simulated artifacts to Results Workspace.'
          );
          return {
            ...next,
            status: 'completed',
            progress: 100,
            currentStepId: null,
            artifacts: DEMO_SAMPLE_ARTIFACTS,
            events: [
              makeEvent(
                'mission_completed',
                'Demo Mission completed. All outputs are simulated local artifacts.'
              ),
              ...next.events,
            ],
          };
        }

        return prev;
      });
    }, 1250);
  }, [clearStageTimer]);

  // Trigger next tick automatically whenever mission is running
  useEffect(() => {
    if (mission.status === 'running') {
      runNextTick();
    } else {
      clearStageTimer();
    }
  }, [mission.status, mission.currentStepId, runNextTick, clearStageTimer]);

  const startDemoMission = useCallback(
    (customObjective?: string) => {
      clearStageTimer();
      const base = createInitialDemoMission(
        customObjective?.trim() || DEMO_MISSION_OBJECTIVE
      );
      let next = updateStepAndAgent(
        base,
        'step-understand',
        'running',
        'Parsing Python exam requirements...'
      );
      next = {
        ...next,
        status: 'running',
        progress: 10,
        currentStepId: 'step-understand',
        events: [
          makeEvent('tool_started', 'Master Orchestrator started understanding phase.'),
          makeEvent(
            'task_created',
            `Demo Mission initialized: "${base.objective}"`
          ),
        ],
      };
      setMission(next);
    },
    [clearStageTimer]
  );

  const pauseMission = useCallback(() => {
    clearStageTimer();
    setMission((prev) =>
      prev.status === 'running' ? { ...prev, status: 'paused' } : prev
    );
  }, [clearStageTimer]);

  const resumeMission = useCallback(() => {
    setMission((prev) =>
      prev.status === 'paused' ? { ...prev, status: 'running' } : prev
    );
  }, []);

  const cancelMission = useCallback(() => {
    clearStageTimer();
    setMission((prev) => ({
      ...prev,
      status: 'cancelled',
      pendingApproval: null,
      plan: {
        ...prev.plan,
        steps: prev.plan.steps.map((s) =>
          s.status === 'running' || s.status === 'awaiting_approval' || s.status === 'pending'
            ? { ...s, status: 'cancelled' }
            : s
        ),
      },
      events: [
        makeEvent('tool_failed', 'Mission cancelled by user.'),
        ...prev.events,
      ],
    }));
  }, [clearStageTimer]);

  const retryFailedStep = useCallback(() => {
    setMission((prev) => {
      if (prev.status !== 'failed' || !prev.currentStepId) return prev;
      const next = updateStepAndAgent(
        prev,
        prev.currentStepId,
        'running',
        'Retrying simulated execution...'
      );
      return {
        ...next,
        status: 'running',
        events: [
          makeEvent(
            'retry_attempted',
            `Retrying step "${prev.currentStepId}" in Demo Mode.`
          ),
          ...next.events,
        ],
      };
    });
  }, []);

  const resolveApproval = useCallback(
    (decision: 'approve' | 'reject' | 'modify', modifiedNote?: string) => {
      setMission((prev) => {
        if (!prev.pendingApproval) return prev;

        if (decision === 'reject') {
          const next = updateStepAndAgent(
            prev,
            'step-plan',
            'cancelled',
            'Calendar write rejected by user.'
          );
          return {
            ...next,
            status: 'cancelled',
            pendingApproval: null,
            events: [
              makeEvent(
                'tool_failed',
                'User rejected simulated Calendar Event creation. Mission halted.'
              ),
              ...next.events,
            ],
          };
        }

        const planNote =
          decision === 'modify' && modifiedNote?.trim()
            ? `Approved with modification: "${modifiedNote.trim()}" (Simulated).`
            : 'Approved simulated 120-minute study block.';

        let next = updateStepAndAgent(prev, 'step-plan', 'completed', planNote);
        next = updateStepAndAgent(
          next,
          'step-execute',
          'running',
          'Synthesizing Python notes & active recall quiz...'
        );

        return {
          ...next,
          status: 'running',
          progress: 48,
          currentStepId: 'step-execute',
          pendingApproval: null,
          events: [
            makeEvent('tool_requested', 'Requested Study Notes Synthesizer & Quizzer.'),
            makeEvent(
              'tool_completed',
              decision === 'modify'
                ? `Calendar event modified & approved (${modifiedNote?.trim() || 'custom'}).`
                : 'User approved simulated Calendar Event creation.'
            ),
            ...next.events,
          ],
        };
      });
    },
    []
  );

  return {
    mission,
    simulateFailureOnce,
    setSimulateFailureOnce,
    startDemoMission,
    pauseMission,
    resumeMission,
    cancelMission,
    retryFailedStep,
    resolveApproval,
  };
}
