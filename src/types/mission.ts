export type WorkflowStageId = 'understand' | 'plan' | 'execute' | 'verify' | 'deliver';

export type StageStatus =
  | 'pending'
  | 'running'
  | 'completed'
  | 'failed'
  | 'awaiting_approval'
  | 'cancelled';

export type MissionStatus =
  | 'idle'
  | 'running'
  | 'paused'
  | 'awaiting_approval'
  | 'failed'
  | 'completed'
  | 'cancelled';

export type AgentRoleId =
  | 'master-orchestrator'
  | 'research-agent'
  | 'study-agent'
  | 'planning-agent'
  | 'document-agent'
  | 'vision-agent'
  | 'verification-agent';

export interface AgentRole {
  id: AgentRoleId;
  name: string;
  description: string;
  assignedTask: string;
  supportedTools: string[];
  status: StageStatus;
  outputPreview: string;
  isProposed: true;
}

export interface ToolDefinition {
  id: string;
  name: string;
  category: string;
  requiresApproval: boolean;
  isSimulated: boolean;
}

export interface ToolCall {
  id: string;
  toolId: string;
  toolName: string;
  stepId: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  summary: string;
  timestamp: string;
}

export interface ExecutionStep {
  id: string;
  stage: WorkflowStageId;
  title: string;
  description: string;
  agentRole: AgentRoleId;
  dependencies: string[];
  tools: string[];
  status: StageStatus;
  details: string;
  output?: string;
}

export interface ExecutionPlan {
  id: string;
  missionId: string;
  steps: ExecutionStep[];
}

export type ExecutionEventType =
  | 'task_created'
  | 'plan_generated'
  | 'tool_requested'
  | 'approval_requested'
  | 'tool_started'
  | 'tool_completed'
  | 'tool_failed'
  | 'retry_attempted'
  | 'result_verified'
  | 'mission_completed';

export interface ExecutionEvent {
  id: string;
  type: ExecutionEventType;
  timestamp: string;
  summary: string;
  toolResult?: string;
  isSimulated: boolean;
}

export type SensitiveActionType =
  | 'send_email'
  | 'modify_files'
  | 'create_calendar_event'
  | 'share_external';

export interface ApprovalRequest {
  id: string;
  missionId: string;
  stepId: string;
  actionType: SensitiveActionType;
  title: string;
  proposedAction: string;
  affectedResources: string[];
  consequences: string;
  isSimulated: true;
}

export type ArtifactCategory =
  | 'study_notes'
  | 'research_summary'
  | 'study_schedule'
  | 'quiz'
  | 'document'
  | 'source_reference';

export interface MissionArtifact {
  id: string;
  title: string;
  category: ArtifactCategory;
  format: 'md' | 'txt';
  content: string;
  isSimulated: true;
}

export interface AgentMission {
  id: string;
  objective: string;
  status: MissionStatus;
  progress: number;
  elapsedSeconds: number;
  currentStepId: string | null;
  plan: ExecutionPlan;
  agents: AgentRole[];
  availableTools: ToolDefinition[];
  events: ExecutionEvent[];
  artifacts: MissionArtifact[];
  pendingApproval: ApprovalRequest | null;
  isDemo: boolean;
}
