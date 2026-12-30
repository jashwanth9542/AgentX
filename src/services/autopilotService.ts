import type { LibraryArtifact, QuizQuestion, StudyTask } from '../types/autopilot';

const AUTOPILOT_STORAGE_KEY = 'agentx_autopilot_v1';
const AUTOPILOT_SCHEMA_VERSION = 1;

export interface PersistedAutopilotData {
  schemaVersion: number;
  tasks: StudyTask[];
  artifacts: LibraryArtifact[];
}

export const DEFAULT_STUDY_TASKS: StudyTask[] = [
  {
    id: 'task-1',
    title: 'Revise Python Dictionaries & List Comprehensions',
    subject: 'Python',
    priority: 'high',
    deadline: '2026-12-30',
    daySlot: 'Tue',
    completed: false,
    createdAt: '2026-12-29T09:00:00.000Z',
  },
  {
    id: 'task-2',
    title: 'Solve 5 Graph Traversal Problems',
    subject: 'Algorithms',
    priority: 'medium',
    deadline: '2026-12-31',
    daySlot: 'Wed',
    completed: true,
    createdAt: '2026-12-29T09:10:00.000Z',
  },
];

export const DEFAULT_LIBRARY_ARTIFACTS: LibraryArtifact[] = [
  {
    id: 'lib-1',
    title: 'Two-Hour Python Exam Study Plan',
    subject: 'Python',
    category: 'Study Schedule',
    format: 'md',
    createdAt: '2026-12-29',
    missionId: 'MSN-2026-PY02',
    isDemo: true,
    content: `# Two-Hour Python Exam Study Plan (Demo Material)\n\n- 00:00–00:30: Core Syntax & Slicing\n- 00:30–01:05: Lists, Dicts, Sets & Comprehensions\n- 01:05–01:40: Functions, OOP & Generators\n- 01:40–02:00: Timed Active Recall Quiz\n`,
  },
  {
    id: 'lib-2',
    title: 'Operating Systems Deadlock Cheat Sheet',
    subject: 'Operating Systems',
    category: 'Revision Notes',
    format: 'md',
    createdAt: '2026-12-28',
    missionId: 'MSN-DEMO-OS01',
    isDemo: true,
    content: `# OS Deadlock Conditions (Demo Material)\n\n1. Mutual Exclusion\n2. Hold and Wait\n3. No Preemption\n4. Circular Wait\n`,
  },
];

export const SAMPLE_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q-1',
    difficulty: 'easy',
    subject: 'Python',
    question: 'What is the output of len({1, 2, 2, 3}) in Python?',
    options: ['4', '3', '2', 'TypeError'],
    correctIndex: 1,
    explanation: 'A Python set automatically deduplicates elements, leaving {1, 2, 3} with length 3.',
  },
  {
    id: 'q-2',
    difficulty: 'medium',
    subject: 'Python',
    question: 'Why should mutable objects like [] be avoided as default function arguments?',
    options: [
      'They cause a SyntaxError at runtime',
      'They are evaluated once at function definition and shared across calls',
      'They cannot be iterated inside loops',
      'Python converts them to tuples automatically',
    ],
    correctIndex: 1,
    explanation: 'Default argument objects are bound once when def executes, so mutations persist across calls.',
  },
  {
    id: 'q-3',
    difficulty: 'medium',
    subject: 'Algorithms',
    question: 'What is the average-case time complexity of looking up a key in a hash map?',
    options: ['O(n)', 'O(log n)', 'O(1)', 'O(n log n)'],
    correctIndex: 2,
    explanation: 'Hash maps compute the bucket index directly from the key hash, giving O(1) average lookup.',
  },
  {
    id: 'q-4',
    difficulty: 'hard',
    subject: 'Python',
    question: 'Which keyword pauses a function and returns an iterator yielding values lazily?',
    options: ['return', 'async', 'yield', 'lambda'],
    correctIndex: 2,
    explanation: 'Using yield turns a function into a generator that produces items on demand with O(1) memory.',
  },
];

export function getAutopilotStorageKey(accountId = 'guest'): string {
  return accountId === 'guest'
    ? AUTOPILOT_STORAGE_KEY
    : `${AUTOPILOT_STORAGE_KEY}::${accountId}`;
}

export function loadAutopilotData(accountId = 'guest'): PersistedAutopilotData {
  const fallback: PersistedAutopilotData = {
    schemaVersion: AUTOPILOT_SCHEMA_VERSION,
    tasks: DEFAULT_STUDY_TASKS,
    artifacts: DEFAULT_LIBRARY_ARTIFACTS,
  };

  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(getAutopilotStorageKey(accountId));
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedAutopilotData>;
    if (parsed.schemaVersion !== AUTOPILOT_SCHEMA_VERSION) return fallback;
    return {
      schemaVersion: AUTOPILOT_SCHEMA_VERSION,
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : fallback.tasks,
      artifacts: Array.isArray(parsed.artifacts) ? parsed.artifacts : fallback.artifacts,
    };
  } catch {
    return fallback;
  }
}

export function saveAutopilotData(
  data: PersistedAutopilotData,
  accountId = 'guest'
): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(getAutopilotStorageKey(accountId), JSON.stringify(data));
  } catch {
    // Ignore storage quota errors
  }
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportTasksAsIcs(tasks: StudyTask[]): void {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AgentX//Student Autopilot//EN',
  ];

  tasks.forEach((t) => {
    const dateCompact = (t.deadline || '2026-12-30').replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${t.id}@agentx.local`);
    lines.push(`DTSTART;VALUE=DATE:${dateCompact}`);
    lines.push(`SUMMARY:[${t.subject}] ${t.title}`);
    lines.push(`DESCRIPTION:Priority: ${t.priority.toUpperCase()} (Exported from AgentX Local Study Planner)`);
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  downloadTextFile('agentx-study-plan.ics', lines.join('\r\n'), 'text/calendar');
}
