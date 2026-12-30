/**
 * Phase 8: Personal Routines & Voice Shortcuts engine.
 *
 * Includes all 7 default routine templates, strict action allowlisting
 * (no scripts/shells), recursion/cycle prevention, version tracking, and
 * approval preservation (routines never bypass approval requirements).
 */

import { AgentXError } from './errors.ts';

export interface RoutineStepDef {
  action: string;
  description: string;
  handler: 'backend' | 'device' | 'youtube-search' | 'companion.research';
  parameters?: Record<string, unknown>;
  requiresApproval?: boolean;
}

export interface RoutineTemplate {
  slug: string;
  name: string;
  triggerPhrase: string;
  description: string;
  isDefault: true;
  version: number;
  steps: RoutineStepDef[];
}

export const ALLOWED_ROUTINE_ACTIONS = new Set([
  'open_application',
  'open_website',
  'open_study_planner',
  'open_calendar',
  'start_timer',
  'stop_timer',
  'pause_media',
  'resume_media',
  'activate_focus_mode',
  'deactivate_focus_mode',
  'show_notifications',
  'retrieve_reminders',
  'retrieve_calendar_events',
  'retrieve_tasks',
  'retrieve_emails_summary',
  'retrieve_project_context',
  'generate_daily_briefing',
  'generate_revision_plan',
  'prepare_approval_reminders',
  'search_youtube',
  'research',
]);

export const DEFAULT_ROUTINE_TEMPLATES: RoutineTemplate[] = [
  {
    slug: 'start_study_mode',
    name: 'Start Study Mode',
    triggerPhrase: 'start study mode',
    description: 'Opens VS Code and study planner, starts a focus timer, and displays learning tasks.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'open_application', description: 'Request opening VS Code', handler: 'device', parameters: { application: 'vscode' } },
      { action: 'open_study_planner', description: 'Request opening the study planner', handler: 'device' },
      { action: 'start_timer', description: 'Start a 25-minute focus timer', handler: 'device', parameters: { minutes: 25, label: 'Study Focus' } },
      { action: 'retrieve_tasks', description: 'Show today learning tasks', handler: 'backend' },
    ],
  },
  {
    slug: 'start_my_day',
    name: 'Start My Day',
    triggerPhrase: 'start my day',
    description: 'Builds a prioritized daily briefing from reminders, calendar, tasks, and authorized emails.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'retrieve_reminders', description: 'Retrieve today reminders', handler: 'backend' },
      { action: 'retrieve_calendar_events', description: 'Retrieve upcoming Google Calendar events', handler: 'backend' },
      { action: 'retrieve_tasks', description: 'Retrieve important pending tasks', handler: 'backend' },
      { action: 'retrieve_emails_summary', description: 'Retrieve authorized relevant email summary', handler: 'backend' },
      { action: 'generate_daily_briefing', description: 'Produce prioritized daily briefing', handler: 'backend' },
    ],
  },
  {
    slug: 'start_work_mode',
    name: 'Start Work Mode',
    triggerPhrase: 'start work mode',
    description: 'Opens Gmail, Google Drive, and Google Calendar, and shows pending work.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'open_website', description: 'Request opening Gmail', handler: 'device', parameters: { url: 'https://mail.google.com/' } },
      { action: 'open_website', description: 'Request opening Google Drive', handler: 'device', parameters: { url: 'https://drive.google.com/' } },
      { action: 'open_website', description: 'Request opening Google Calendar', handler: 'device', parameters: { url: 'https://calendar.google.com/' } },
      { action: 'retrieve_tasks', description: 'Display pending work', handler: 'backend' },
    ],
  },
  {
    slug: 'focus_mode',
    name: 'Focus Mode',
    triggerPhrase: 'focus mode',
    description: 'Starts a focus timer and asks supported devices to minimize distractions.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'start_timer', description: 'Start a 45-minute focus timer', handler: 'device', parameters: { minutes: 45, label: 'Deep Focus' } },
      { action: 'activate_focus_mode', description: 'Request hiding supported distractions and pausing nonessential notifications', handler: 'device' },
    ],
  },
  {
    slug: 'take_a_break',
    name: 'Take a Break',
    triggerPhrase: 'take a break',
    description: 'Pauses media and starts a short break timer.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'pause_media', description: 'Request pausing media playback', handler: 'device' },
      { action: 'start_timer', description: 'Start a 5-minute break timer', handler: 'device', parameters: { minutes: 5, label: 'Break' } },
    ],
  },
  {
    slug: 'exam_preparation_mode',
    name: 'Exam Preparation Mode',
    triggerPhrase: 'exam preparation mode',
    description: 'Reviews subjects and deadlines, builds a revision plan, and prepares reminders for approval.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'retrieve_calendar_events', description: 'Check upcoming exam dates and free revision slots', handler: 'backend' },
      { action: 'retrieve_project_context', description: 'Load saved academic subjects and goals', handler: 'backend' },
      { action: 'generate_revision_plan', description: 'Create structured revision plan', handler: 'backend' },
      { action: 'prepare_approval_reminders', description: 'Prepare revision reminders for explicit approval', handler: 'backend', requiresApproval: true },
    ],
  },
  {
    slug: 'coding_mode',
    name: 'Coding Mode',
    triggerPhrase: 'coding mode',
    description: 'Opens preferred code editor, loads project context, and shows pending coding tasks.',
    isDefault: true,
    version: 1,
    steps: [
      { action: 'open_application', description: 'Request opening preferred code editor', handler: 'device', parameters: { application: 'vscode' } },
      { action: 'retrieve_project_context', description: 'Retrieve selected project context', handler: 'backend' },
      { action: 'retrieve_tasks', description: 'Show pending coding tasks', handler: 'backend' },
    ],
  },
];

export function validateRoutineSteps(steps: unknown, routineTrigger?: string): RoutineStepDef[] {
  if (!Array.isArray(steps) || steps.length === 0 || steps.length > 10) {
    throw new AgentXError('INVALID_INPUT', 'Routine must define between 1 and 10 steps.');
  }

  const normalizedTrigger = (routineTrigger ?? '').trim().toLowerCase();
  const out: RoutineStepDef[] = [];
  for (const raw of steps) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new AgentXError('INVALID_INPUT', 'Each routine step must be an object.');
    }
    const obj = raw as Record<string, unknown>;
    const action = String(obj.action ?? '').trim();

    // Prevent recursive routines and arbitrary scripts.
    if (action === 'run_routine' || action === 'routine.execute' || action === 'exec' || action === 'script') {
      throw new AgentXError('PERMISSION_DENIED', 'Recursive routines and arbitrary scripts are forbidden.');
    }
    if (!ALLOWED_ROUTINE_ACTIONS.has(action)) {
      throw new AgentXError('UNSUPPORTED_ACTION', `Routine action "${action}" is not allowed.`);
    }
    const description = String(obj.description ?? action).trim().slice(0, 200);
    if (normalizedTrigger && description.toLowerCase() === `run ${normalizedTrigger}`) {
      throw new AgentXError('INVALID_INPUT', 'Routine cannot invoke itself recursively.');
    }
    const handlerRaw = String(obj.handler ?? 'backend');
    const handler =
      handlerRaw === 'device' || handlerRaw === 'youtube-search' || handlerRaw === 'companion.research'
        ? handlerRaw
        : 'backend';
    const parameters =
      obj.parameters && typeof obj.parameters === 'object' && !Array.isArray(obj.parameters)
        ? (obj.parameters as Record<string, unknown>)
        : {};

    out.push({
      action,
      description,
      handler,
      parameters,
      requiresApproval: Boolean(obj.requiresApproval) || action === 'prepare_approval_reminders',
    });
  }
  return out;
}

export function slugifyRoutineName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'custom_routine';
}
