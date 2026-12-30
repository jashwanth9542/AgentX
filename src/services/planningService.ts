import type { StudyTask } from '../types/autopilot';
import type {
  ClarificationQuestion,
  ScheduleConflict,
  ScheduleProposal,
} from '../types/planning';
import { downloadTextFile } from './autopilotService';

export const DEMO_PLAN_MY_DAY_REQUEST =
  'Mava, I have a Python exam tomorrow, an assignment to finish and a meeting at 6 PM. Plan my day.';

export const DEMO_CLARIFICATION_QUESTION: ClarificationQuestion = {
  id: 'clarify-py-time',
  question:
    'Got it! Before your 6:00 PM meeting, how much focused time should we reserve for your Python exam revision?',
  suggestedOptions: ['90 minutes (Recommended)', '60 minutes', '120 minutes'],
  requiredField: 'duration',
};

/**
 * Returns local calendar date in YYYY-MM-DD format (safe for Asia/Kolkata and all local timezones).
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseTimeToMinutes(hhmm?: string): number | null {
  if (!hhmm || !/^\d{2}:\d{2}$/.test(hhmm)) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m;
}

export function computeDurationMinutes(startTime?: string, endTime?: string): number {
  const s = parseTimeToMinutes(startTime);
  const e = parseTimeToMinutes(endTime);
  if (s === null || e === null || e <= s) return 0;
  return e - s;
}

export function validateTaskTimeRange(
  startTime?: string,
  endTime?: string
): { valid: boolean; error?: string; durationMinutes: number } {
  if (!startTime && !endTime) {
    return { valid: true, durationMinutes: 30 };
  }
  const s = parseTimeToMinutes(startTime);
  const e = parseTimeToMinutes(endTime);
  if (s === null || e === null) {
    return {
      valid: false,
      error: 'Enter valid HH:MM start and end times.',
      durationMinutes: 0,
    };
  }
  if (e <= s) {
    return {
      valid: false,
      error: 'End time must be after start time.',
      durationMinutes: 0,
    };
  }
  return { valid: true, durationMinutes: e - s };
}

/**
 * Real interval overlap detection across scheduled tasks.
 */
export function detectScheduleConflicts(tasks: StudyTask[]): ScheduleConflict[] {
  const conflicts: ScheduleConflict[] = [];
  const timed = tasks.filter(
    (t) => !t.completed && parseTimeToMinutes(t.startTime) !== null && parseTimeToMinutes(t.endTime) !== null
  );

  for (let i = 0; i < timed.length; i += 1) {
    for (let j = i + 1; j < timed.length; j += 1) {
      const a = timed[i];
      const b = timed[j];
      if (a.deadline && b.deadline && a.deadline !== b.deadline) continue;
      const aStart = parseTimeToMinutes(a.startTime)!;
      const aEnd = parseTimeToMinutes(a.endTime)!;
      const bStart = parseTimeToMinutes(b.startTime)!;
      const bEnd = parseTimeToMinutes(b.endTime)!;

      if (aStart < bEnd && aEnd > bStart) {
        conflicts.push({
          taskAId: a.id,
          taskBId: b.id,
          taskATitle: a.title,
          taskBTitle: b.title,
          overlapWindow: `${a.startTime}–${a.endTime} overlaps ${b.startTime}–${b.endTime}`,
        });
      }
    }
  }

  return conflicts;
}

export function createDemoScheduleProposal(
  durationChoice: string = '90 minutes'
): ScheduleProposal {
  const pyMins = durationChoice.includes('120')
    ? 120
    : durationChoice.includes('60')
    ? 60
    : 90;
  const pyEnd = pyMins === 120 ? '16:00' : pyMins === 60 ? '15:00' : '15:30';
  const assignStart = pyMins === 120 ? '16:15' : pyMins === 60 ? '15:15' : '15:45';
  const assignEnd = pyMins === 120 ? '17:30' : pyMins === 60 ? '16:45' : '17:15';
  const today = getLocalDateString();
  const nowIso = new Date().toISOString();
  const proposalId = `prop-${Date.now()}`;

  const tasks: StudyTask[] = [
    {
      id: `${proposalId}-py`,
      proposalId,
      title: 'Python Exam Revision (Active Recall)',
      subject: 'Python',
      priority: 'high',
      deadline: today,
      daySlot: 'Tue',
      startTime: '14:00',
      endTime: pyEnd,
      durationMinutes: pyMins,
      reminderEnabled: true,
      isDemo: true,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: `${proposalId}-assign`,
      proposalId,
      title: 'Finish Course Assignment',
      subject: 'Coursework',
      priority: 'high',
      deadline: today,
      daySlot: 'Tue',
      startTime: assignStart,
      endTime: assignEnd,
      durationMinutes: computeDurationMinutes(assignStart, assignEnd),
      reminderEnabled: true,
      isDemo: true,
      completed: false,
      createdAt: nowIso,
    },
    {
      id: `${proposalId}-meet`,
      proposalId,
      title: 'Team Project Meeting',
      subject: 'Meeting',
      priority: 'medium',
      deadline: today,
      daySlot: 'Tue',
      startTime: '18:00',
      endTime: '19:00',
      durationMinutes: 60,
      reminderEnabled: true,
      isDemo: true,
      completed: false,
      createdAt: nowIso,
    },
  ];

  return {
    id: proposalId,
    summary:
      'Simulated Demo Schedule: Python revision + Assignment before your 6:00 PM meeting with a 15-min buffer.',
    tasks,
    conflicts: detectScheduleConflicts(tasks),
    requiresApproval: true,
    isDemo: true,
  };
}

/**
 * Exports scheduled tasks as a valid RFC-5545 .ics calendar file.
 */
export function exportScheduleAsIcs(tasks: StudyTask[]): void {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//AgentX//Daily Schedule//EN',
  ];

  tasks.forEach((t) => {
    const dateCompact = (t.deadline || getLocalDateString()).replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${t.id}@agentx.local`);

    if (t.startTime && t.endTime) {
      const startCompact = t.startTime.replace(':', '') + '00';
      const endCompact = t.endTime.replace(':', '') + '00';
      lines.push(`DTSTART:${dateCompact}T${startCompact}`);
      lines.push(`DTEND:${dateCompact}T${endCompact}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${dateCompact}`);
    }

    lines.push(`SUMMARY:[${t.subject}] ${t.title}`);
    lines.push(
      `DESCRIPTION:Priority: ${t.priority.toUpperCase()} | ${t.isDemo ? 'Demo Schedule' : 'Student Schedule'}`
    );
    lines.push('END:VEVENT');
  });

  lines.push('END:VCALENDAR');
  downloadTextFile('agentx-daily-schedule.ics', lines.join('\r\n'), 'text/calendar');
}

export interface DailyBriefingSummary {
  dateLabel: string;
  pendingCount: number;
  completedCount: number;
  overdueCount: number;
  recurringCount: number;
  nextTask: StudyTask | null;
  estimatedFreeMinutes: number;
  spokenSummary: string;
}

export function isTaskOverdue(task: StudyTask, now: Date = new Date()): boolean {
  if (task.completed) return false;
  const todayLocal = getLocalDateString(now);
  if (task.dueAtIso) {
    return new Date(task.dueAtIso).getTime() < now.getTime();
  }
  if (task.deadline && task.deadline < todayLocal) return true;
  if ((!task.deadline || task.deadline === todayLocal) && task.endTime) {
    const endMins = parseTimeToMinutes(task.endTime);
    const nowMins = now.getHours() * 60 + now.getMinutes();
    if (endMins !== null && nowMins > endMins) return true;
  }
  return false;
}

export function generateDailyBriefing(
  tasks: StudyTask[],
  now: Date = new Date()
): DailyBriefingSummary {
  const todayLocal = getLocalDateString(now);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const pending = tasks.filter((t) => !t.completed);
  const completed = tasks.filter((t) => t.completed);
  const overdue = pending.filter((t) => isTaskOverdue(t, now));
  const recurring = pending.filter(
    (t) => t.recurrence === 'daily' || t.recurrence === 'weekly'
  );

  // Find next upcoming task today (or earliest pending)
  const upcomingSorted = [...pending]
    .filter((t) => !isTaskOverdue(t, now))
    .sort((a, b) => {
      if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline);
      const aM = parseTimeToMinutes(a.startTime) ?? 9999;
      const bM = parseTimeToMinutes(b.startTime) ?? 9999;
      return aM - bM;
    });

  const nextTask = upcomingSorted[0] ?? overdue[0] ?? null;

  // Estimate remaining focus minutes today up to 22:00 (1320 mins)
  const dayEndMins = 22 * 60;
  const remainingDayMins = Math.max(0, dayEndMins - Math.max(nowMins, 9 * 60));
  const scheduledTodayMins = pending
    .filter((t) => !t.deadline || t.deadline === todayLocal)
    .reduce(
      (acc, t) =>
        acc + (t.durationMinutes ?? (computeDurationMinutes(t.startTime, t.endTime) || 30)),
      0
    );
  const estimatedFreeMinutes = Math.max(0, remainingDayMins - scheduledTodayMins);

  const dateLabel = now.toLocaleDateString([], {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  let spokenSummary = `You have ${pending.length} pending ${
    pending.length === 1 ? 'task' : 'tasks'
  } and ${completed.length} completed.`;
  if (overdue.length > 0) {
    spokenSummary += ` ${overdue.length} ${
      overdue.length === 1 ? 'task is' : 'tasks are'
    } overdue.`;
  }
  if (nextTask) {
    const timeInfo = nextTask.startTime ? ` at ${nextTask.startTime}` : '';
    spokenSummary += ` Next up: ${nextTask.title}${timeInfo}.`;
  } else if (pending.length === 0) {
    spokenSummary = 'You have no pending tasks right now. Great job!';
  }

  return {
    dateLabel,
    pendingCount: pending.length,
    completedCount: completed.length,
    overdueCount: overdue.length,
    recurringCount: recurring.length,
    nextTask,
    estimatedFreeMinutes,
    spokenSummary,
  };
}

export interface DeterministicScheduleResult {
  scheduledTasks: StudyTask[];
  unscheduledTasks: StudyTask[];
  conflicts: ScheduleConflict[];
  isRuleBased: true;
}

function minutesToHHMM(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Deterministic rule-based automatic day planner.
 * Preserves fixed commitments, sorts flexible tasks by deadline + priority,
 * inserts optional 10-minute breaks, and reports any tasks that cannot fit.
 */
export function generateDeterministicSchedule(params: {
  tasks: StudyTask[];
  dayStartHHMM?: string;
  dayEndHHMM?: string;
  breakMinutes?: number;
  targetDate?: string;
}): DeterministicScheduleResult {
  const {
    tasks,
    dayStartHHMM = '09:00',
    dayEndHHMM = '21:00',
    breakMinutes = 10,
    targetDate = getLocalDateString(),
  } = params;

  const startBound = parseTimeToMinutes(dayStartHHMM) ?? 9 * 60;
  const endBound = parseTimeToMinutes(dayEndHHMM) ?? 21 * 60;

  const pending = tasks.filter((t) => !t.completed);
  const fixed: StudyTask[] = [];
  const flexible: StudyTask[] = [];

  for (const t of pending) {
    const s = parseTimeToMinutes(t.startTime);
    const e = parseTimeToMinutes(t.endTime);
    if ((t.isFixedCommitment || (s !== null && e !== null && e > s)) && (!t.deadline || t.deadline === targetDate)) {
      fixed.push({ ...t, isFixedCommitment: true });
    } else {
      flexible.push(t);
    }
  }

  const fixedConflicts = detectScheduleConflicts(fixed);

  // Build sorted occupied intervals from fixed commitments
  const occupied = fixed
    .map((t) => ({
      start: parseTimeToMinutes(t.startTime)!,
      end: parseTimeToMinutes(t.endTime)!,
    }))
    .sort((a, b) => a.start - b.start);

  // Sort flexible tasks by deadline ascending, then priority (high > medium > low)
  const prioRank = { high: 0, medium: 1, low: 2 };
  const sortedFlex = [...flexible].sort((a, b) => {
    if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline);
    return prioRank[a.priority] - prioRank[b.priority];
  });

  const scheduledFlex: StudyTask[] = [];
  const unscheduledTasks: StudyTask[] = [];

  for (const task of sortedFlex) {
    const dur = Math.max(15, task.durationMinutes ?? 45);
    let cursor = startBound;
    let placed = false;

    for (const block of occupied) {
      if (cursor + dur <= block.start) {
        scheduledFlex.push({
          ...task,
          deadline: targetDate,
          startTime: minutesToHHMM(cursor),
          endTime: minutesToHHMM(cursor + dur),
          durationMinutes: dur,
        });
        occupied.push({ start: cursor, end: cursor + dur + breakMinutes });
        occupied.sort((a, b) => a.start - b.start);
        placed = true;
        break;
      }
      if (cursor < block.end + breakMinutes) {
        cursor = block.end + breakMinutes;
      }
    }

    if (!placed && cursor + dur <= endBound) {
      scheduledFlex.push({
        ...task,
        deadline: targetDate,
        startTime: minutesToHHMM(cursor),
        endTime: minutesToHHMM(cursor + dur),
        durationMinutes: dur,
      });
      occupied.push({ start: cursor, end: cursor + dur + breakMinutes });
      occupied.sort((a, b) => a.start - b.start);
      placed = true;
    }

    if (!placed) {
      unscheduledTasks.push(task);
    }
  }

  const allScheduled = [...fixed, ...scheduledFlex].sort(
    (a, b) => (parseTimeToMinutes(a.startTime) ?? 0) - (parseTimeToMinutes(b.startTime) ?? 0)
  );

  return {
    scheduledTasks: allScheduled,
    unscheduledTasks,
    conflicts: fixedConflicts,
    isRuleBased: true,
  };
}
