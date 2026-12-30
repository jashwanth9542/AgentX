import type {
  AgentMission,
  AgentRole,
  ApprovalRequest,
  ExecutionEvent,
  ExecutionStep,
  MissionArtifact,
  ToolDefinition,
} from '../types/mission';

export const DEMO_MISSION_OBJECTIVE =
  'Prepare a complete two-hour Python exam study plan.';

export const DEMO_AVAILABLE_TOOLS: ToolDefinition[] = [
  {
    id: 'tool-syllabus',
    name: 'Syllabus Parser',
    category: 'Academic',
    requiresApproval: false,
    isSimulated: true,
  },
  {
    id: 'tool-notes',
    name: 'Study Notes Synthesizer',
    category: 'Study',
    requiresApproval: false,
    isSimulated: true,
  },
  {
    id: 'tool-quiz',
    name: 'Active Recall Quizzer',
    category: 'Assessment',
    requiresApproval: false,
    isSimulated: true,
  },
  {
    id: 'tool-calendar',
    name: 'Calendar Event Writer',
    category: 'Scheduling',
    requiresApproval: true,
    isSimulated: true,
  },
  {
    id: 'tool-exporter',
    name: 'Markdown Doc Packager',
    category: 'Documents',
    requiresApproval: false,
    isSimulated: true,
  },
];

export function createInitialDemoRoles(): AgentRole[] {
  return [
    {
      id: 'master-orchestrator',
      name: 'Master Orchestrator',
      description: 'Decomposes mission objective & coordinates stage handoffs.',
      assignedTask: 'Understand scope & sequence 5-stage Python exam plan',
      supportedTools: ['Mission Planner', 'Dependency Graph'],
      status: 'pending',
      outputPreview: 'Awaiting mission start (Simulated Demo)',
      isProposed: true,
    },
    {
      id: 'research-agent',
      name: 'Research Agent',
      description: 'Gathers syllabus topics, exam weightage & reference docs.',
      assignedTask: 'Compile core Python 3 exam topics & documentation links',
      supportedTools: ['Syllabus Parser', 'Reference Indexer'],
      status: 'pending',
      outputPreview: 'Standby',
      isProposed: true,
    },
    {
      id: 'study-agent',
      name: 'Study Agent',
      description: 'Creates concise notes, worked examples & active-recall quizzes.',
      assignedTask: 'Generate Python revision notes & 5-question practice quiz',
      supportedTools: ['Study Notes Synthesizer', 'Active Recall Quizzer'],
      status: 'pending',
      outputPreview: 'Standby',
      isProposed: true,
    },
    {
      id: 'planning-agent',
      name: 'Planning Agent',
      description: 'Allocates time-boxed study blocks & requests calendar approval.',
      assignedTask: 'Structure 120-minute study block & propose calendar event',
      supportedTools: ['Calendar Event Writer'],
      status: 'pending',
      outputPreview: 'Standby',
      isProposed: true,
    },
    {
      id: 'document-agent',
      name: 'Document Agent',
      description: 'Formats deliverables into downloadable Markdown & text artifacts.',
      assignedTask: 'Bundle notes, schedule & quiz into exportable files',
      supportedTools: ['Markdown Doc Packager'],
      status: 'pending',
      outputPreview: 'Standby',
      isProposed: true,
    },
    {
      id: 'vision-agent',
      name: 'Vision Agent',
      description: 'Processes lecture slides or handwritten notes when attached.',
      assignedTask: 'Optional slide/whiteboard OCR (idle in text-only demo)',
      supportedTools: ['Slide OCR', 'Diagram Reader'],
      status: 'pending',
      outputPreview: 'Standby (optional)',
      isProposed: true,
    },
    {
      id: 'verification-agent',
      name: 'Verification Agent',
      description: 'Audits completeness, time totals & factual consistency.',
      assignedTask: 'Verify 120-minute total & quiz answer key accuracy',
      supportedTools: ['Consistency Checker'],
      status: 'pending',
      outputPreview: 'Standby',
      isProposed: true,
    },
  ];
}

export function createInitialDemoSteps(): ExecutionStep[] {
  return [
    {
      id: 'step-understand',
      stage: 'understand',
      title: 'Parse Exam Objective & Constraints',
      description: 'Extract 2-hour budget, Python scope, and target deliverables.',
      agentRole: 'master-orchestrator',
      dependencies: [],
      tools: ['Syllabus Parser'],
      status: 'pending',
      details:
        'Analyzes prompt constraints: 120 minutes total, Python fundamentals + data structures + practice quiz.',
    },
    {
      id: 'step-plan',
      stage: 'plan',
      title: 'Generate 120-Minute Study Blueprint',
      description: 'Allocate timed blocks and schedule calendar approval gate.',
      agentRole: 'planning-agent',
      dependencies: ['step-understand'],
      tools: ['Calendar Event Writer'],
      status: 'pending',
      details:
        'Creates 4 time-boxed blocks (30m syntax, 35m data structures, 35m functions/OOP, 20m quiz). Requires human approval before simulated calendar write.',
    },
    {
      id: 'step-execute',
      stage: 'execute',
      title: 'Synthesize Notes, Quiz & References',
      description: 'Draft Python study notes, practice quiz, and reference list.',
      agentRole: 'study-agent',
      dependencies: ['step-plan'],
      tools: ['Study Notes Synthesizer', 'Active Recall Quizzer'],
      status: 'pending',
      details:
        'Generates sample study artifacts in Demo Mode. Supports simulated failure & retry testing.',
    },
    {
      id: 'step-verify',
      stage: 'verify',
      title: 'Audit Schedule Math & Quiz Key',
      description: 'Confirm blocks sum to 120 minutes and all deliverables exist.',
      agentRole: 'verification-agent',
      dependencies: ['step-execute'],
      tools: ['Consistency Checker'],
      status: 'pending',
      details: 'Verifies 30 + 35 + 35 + 20 = 120 mins and checks 5 quiz items.',
    },
    {
      id: 'step-deliver',
      stage: 'deliver',
      title: 'Package Results Workspace Artifacts',
      description: 'Publish downloadable Markdown and text files to Results.',
      agentRole: 'document-agent',
      dependencies: ['step-verify'],
      tools: ['Markdown Doc Packager'],
      status: 'pending',
      details: 'Prepares local .md and .txt downloads for the student.',
    },
  ];
}

export const DEMO_SAMPLE_ARTIFACTS: MissionArtifact[] = [
  {
    id: 'art-schedule',
    title: 'Two-Hour Python Exam Study Schedule',
    category: 'study_schedule',
    format: 'md',
    isSimulated: true,
    content: `# Two-Hour Python Exam Study Plan (Simulated Demo Output)

Total Duration: 120 Minutes

## Block 1 (00:00 – 00:30) — Core Syntax & Control Flow
- Variables, slicing, list comprehensions, truthiness
- Loops, \`enumerate()\`, \`zip()\`, exception handling (\`try/except/finally\`)

## Block 2 (00:30 – 01:05) — Data Structures & Complexity
- Lists vs Tuples vs Sets vs Dictionaries
- Dictionary comprehensions and \`collections.Counter\` / \`defaultdict\`

## Block 3 (01:05 – 01:40) — Functions, OOP & Iterators
- \`*args\`, \`**kwargs\`, lambda, closures, decorators
- Classes, \`__init__\`, \`__repr__\`, inheritance, generators (\`yield\`)

## Block 4 (01:40 – 02:00) — Active Recall Mini-Quiz
- Complete the 5-question timed quiz without notes
- Review missed edge cases
`,
  },
  {
    id: 'art-notes',
    title: 'Python High-Yield Revision Notes',
    category: 'study_notes',
    format: 'md',
    isSimulated: true,
    content: `# Python Exam High-Yield Notes (Simulated Demo Output)

- **Mutable vs Immutable:** \`list\`, \`dict\`, \`set\` are mutable; \`int\`, \`str\`, \`tuple\` are immutable.
- **Default Mutable Arg Trap:** Never use \`def f(x=[])\`; use \`def f(x=None)\`.
- **Slicing:** \`arr[start:stop:step]\` creates a shallow copy; \`arr[::-1]\` reverses.
- **Generators:** Use \`yield\` for O(1) memory lazy iteration over large sequences.
`,
  },
  {
    id: 'art-quiz',
    title: 'Python Active Recall Practice Quiz',
    category: 'quiz',
    format: 'txt',
    isSimulated: true,
    content: `PYTHON EXAM PRACTICE QUIZ (Simulated Demo Output)

1. What is the output of: [x * 2 for x in range(4) if x % 2 == 0]?
   Answer: [0, 4]

2. Why should you avoid mutable default arguments in Python functions?
   Answer: Default values are evaluated once at function definition time, not per call.

3. What is the average time complexity of key lookup in a Python dict?
   Answer: O(1) average case.

4. What keyword turns a function into a lazy generator?
   Answer: yield

5. Which dunder method controls the developer-facing string representation of an object?
   Answer: __repr__
`,
  },
  {
    id: 'art-research',
    title: 'Topic Weightage & Research Summary',
    category: 'research_summary',
    format: 'md',
    isSimulated: true,
    content: `# Python Exam Topic Weightage Summary (Simulated Demo Output)

- **Data Structures & Comprehensions:** ~35% of typical intro/intermediate Python exams.
- **Functions, Scope & OOP:** ~35% including \`*args/**kwargs\` and class methods.
- **Error Handling & Standard Library:** ~15% (\`collections\`, \`itertools\`, file I/O).
- **Debugging & Output Tracing:** ~15% edge-case tracing questions.
`,
  },
  {
    id: 'art-doc',
    title: 'Exam Day Quick Checklist',
    category: 'document',
    format: 'txt',
    isSimulated: true,
    content: `PYTHON EXAM CHECKLIST (Simulated Demo Output)
[ ] Check off-by-one bounds in range() and slicing
[ ] Verify return vs print in traced functions
[ ] Watch for shallow vs deep copy mutations
[ ] Test edge cases: empty list, None, single element
`,
  },
  {
    id: 'art-refs',
    title: 'Official Python Source References',
    category: 'source_reference',
    format: 'md',
    isSimulated: true,
    content: `# Source References (Simulated Demo Output)

- Python 3 Official Documentation: https://docs.python.org/3/
- Python Tutorial — Data Structures: https://docs.python.org/3/tutorial/datastructures.html
- Python Standard Library — collections: https://docs.python.org/3/library/collections.html
`,
  },
];

export const DEMO_CALENDAR_APPROVAL: ApprovalRequest = {
  id: 'apr-cal-01',
  missionId: 'MSN-2026-PY02',
  stepId: 'step-plan',
  actionType: 'create_calendar_event',
  title: 'Create 2-Hour Study Block in Academic Calendar',
  proposedAction:
    'Add "Python Exam 2-Hour Deep Study Block" (120 mins) to your calendar.',
  affectedResources: ['Academic Calendar (Simulated Demo)'],
  consequences:
    'In Phase 7+ with backend connected, this would write a 2-hour event to your linked calendar. In Demo Mode, only the simulated timeline updates.',
  isSimulated: true,
};

export function createInitialDemoMission(
  objective: string = DEMO_MISSION_OBJECTIVE
): AgentMission {
  return {
    id: 'MSN-2026-PY02',
    objective,
    status: 'idle',
    progress: 0,
    elapsedSeconds: 0,
    currentStepId: null,
    plan: {
      id: 'PLAN-PY02',
      missionId: 'MSN-2026-PY02',
      steps: createInitialDemoSteps(),
    },
    agents: createInitialDemoRoles(),
    availableTools: DEMO_AVAILABLE_TOOLS,
    events: [],
    artifacts: [],
    pendingApproval: null,
    isDemo: true,
  };
}

export function formatEventTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

/**
 * Backend-Ready Execution Service Interface
 * Compatible with future FastAPI Server-Sent Events (SSE) streams.
 */
export interface ExecutionService {
  subscribe(listener: (event: ExecutionEvent) => void): () => void;
  connectBackendStream?(missionId: string): () => void;
}

/**
 * Future FastAPI SSE Execution Service Placeholder (Phase 7)
 */
export class BackendExecutionService implements ExecutionService {
  private listeners = new Set<(event: ExecutionEvent) => void>();

  subscribe(listener: (event: ExecutionEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  connectBackendStream(_missionId: string): () => void {
    // Reserved for EventSource(`/api/v1/missions/${missionId}/events`)
    return () => {};
  }
}

export const backendExecutionService = new BackendExecutionService();
