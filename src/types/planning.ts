import type { AgentContext } from './agentx';
import type { StudyTask } from './autopilot';

export interface PlanningRequest {
  rawRequest: string;
  targetDate: string;
  context: AgentContext;
}

export interface ClarificationQuestion {
  id: string;
  question: string;
  suggestedOptions: string[];
  requiredField: 'duration' | 'deadline' | 'priority' | 'time_window';
}

export interface ScheduleConflict {
  taskAId: string;
  taskBId: string;
  taskATitle: string;
  taskBTitle: string;
  overlapWindow: string;
}

export interface ScheduleProposal {
  id: string;
  summary: string;
  tasks: StudyTask[];
  conflicts: ScheduleConflict[];
  requiresApproval: boolean;
  isDemo: boolean;
}

export interface ReminderEvent {
  id: string;
  taskId: string;
  taskTitle: string;
  scheduledTime: string;
  prompt: string;
  isDemo: boolean;
  firedAt: string;
}

export interface FollowUpEvent {
  id: string;
  taskId: string;
  taskTitle: string;
  prompt: string;
  reason: 'missed_window' | 'unfinished';
  isDemo: boolean;
}

export interface ReplanningRequest {
  reason: string;
  remainingTasks: StudyTask[];
  currentTime: string;
  context: AgentContext;
}
