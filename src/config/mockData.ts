import type {
  ActivityLogEntry,
  ConnectedTool,
  NavItem,
  QuickAction,
  TaskTimelineStep,
} from '../types/agentx';

export const NAV_ITEMS: NavItem[] = [
  {
    id: 'command-center',
    label: 'Command Center',
    description: 'Primary autonomous companion & live command stage',
  },
  {
    id: 'daily-assistant',
    label: 'Daily Assistant',
    description: 'Tasks, reminders, daily briefing & timeline',
  },
  {
    id: 'student-autopilot',
    label: 'Student Autopilot',
    description: 'Coursework, deadlines & study cadence orchestration',
  },
  {
    id: 'agent-workspace',
    label: 'Agent Workspace',
    description: 'Multi-step reasoning canvas & document synthesis',
  },
  {
    id: 'vision',
    label: 'AgentX Vision',
    description: 'Screen capture, camera OCR & local visual safety',
  },
  {
    id: 'medi-lens',
    label: 'MediLens',
    description: 'Medicine label OCR, expiry check & safety info',
  },
  {
    id: 'scam-guard',
    label: 'Scam Guard',
    description: 'Local phishing & fraud warning-sign analyzer',
  },
  {
    id: 'task-history',
    label: 'Task History',
    description: 'Previous sessions & command transcripts',
  },
  {
    id: 'memory',
    label: 'Memory',
    description: 'Long-term academic context & preferences',
  },
  {
    id: 'settings',
    label: 'Settings',
    description: 'Personality themes, accessibility & integrations',
  },
];

export const QUICK_ACTIONS: QuickAction[] = [
  {
    id: 'qa-study',
    label: 'Study',
    prompt: 'Create a 45-minute active recall session for my upcoming exam',
    category: 'study',
  },
  {
    id: 'qa-research',
    label: 'Research',
    prompt: 'Summarize recent peer-reviewed papers on my research topic',
    category: 'research',
  },
  {
    id: 'qa-plan',
    label: 'Plan My Day',
    prompt: 'Balance classes, lab prep, and deep study blocks for today',
    category: 'plan',
  },
  {
    id: 'qa-solve',
    label: 'Solve a Problem',
    prompt: 'Walk me through this problem step-by-step without skipping intuition',
    category: 'solve',
  },
];

export const DEMO_TIMELINE_STEPS: TaskTimelineStep[] = [
  {
    id: 'step-1',
    title: 'Campus Context Indexed',
    detail: 'Simulated syllabus & calendar structure loaded in Demo Mode',
    timestamp: '09:00',
    status: 'completed',
  },
  {
    id: 'step-2',
    title: 'Personality Theme Engine',
    detail: 'Dynamic accent & companion mood synchronization active',
    timestamp: '09:02',
    status: 'completed',
  },
  {
    id: 'step-3',
    title: 'Awaiting Student Command',
    detail: 'Ready to preview workflow orchestration (no backend calls)',
    timestamp: 'Live',
    status: 'in_progress',
  },
  {
    id: 'step-4',
    title: 'Gemini + FastAPI Execution',
    detail: 'Reserved for Phase 2 autonomous backend pipeline',
    timestamp: 'Phase 2',
    status: 'queued',
  },
];

export const DEMO_CONNECTED_TOOLS: ConnectedTool[] = [
  { id: 'tool-gemini', name: 'Gemini Core', category: 'Reasoning (Phase 2)', status: 'standby' },
  { id: 'tool-calendar', name: 'Academic Calendar', category: 'Schedule Sync', status: 'connected' },
  { id: 'tool-notes', name: 'Lecture Notes', category: 'Knowledge Base', status: 'connected' },
  { id: 'tool-fastapi', name: 'FastAPI Runtime', category: 'Agent Backend (Phase 2)', status: 'standby' },
];

export const INITIAL_ACTIVITY_LOGS: ActivityLogEntry[] = [
  {
    id: 'log-1',
    timestamp: '09:00:04',
    source: 'AgentX OS',
    message: 'Initialized frontend foundation in Demo Mode (local preview).',
    level: 'system',
  },
  {
    id: 'log-2',
    timestamp: '09:00:06',
    source: 'ThemeEngine',
    message: 'Loaded 4 personality modes: Mava, Bestie, Study, Professional.',
    level: 'info',
  },
  {
    id: 'log-3',
    timestamp: '09:00:09',
    source: 'DemoSimulator',
    message: 'Simulated agent telemetry active. No live AI tasks executed.',
    level: 'demo',
  },
];
