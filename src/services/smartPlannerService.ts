import type { TaskRecurrence } from '../types/autopilot';
import { getLocalDateString } from './planningService';

export interface SmartReminderParseResult {
  matched: boolean;
  title: string;
  deadline: string;
  startTime?: string;
  dueAtIso?: string;
  delaySeconds?: number;
  recurrence: TaskRecurrence;
  recurrenceWeekday?: number;
  recurrenceMonthDay?: number;
  advanceAlertMinutes?: number;
  needsTimeClarification: boolean;
  needsDayClarification: boolean;
  clarificationPrompt?: string;
}

export interface GoalMilestoneDraft {
  id: string;
  dayNumber: number;
  date: string;
  title: string;
  durationMinutes: number;
  completed: boolean;
}

export interface SmartGoalPlan {
  goalId: string;
  title: string;
  targetDays: number;
  deadline: string;
  dailyMinutes: number;
  milestones: GoalMilestoneDraft[];
}

const WORD_NUMBERS: Record<string, number> = {
  one: 1, a: 1, an: 1, first: 1,
  two: 2, second: 2,
  three: 3, third: 3,
  four: 4, fourth: 4,
  five: 5, fifth: 5,
  six: 6, sixth: 6,
  seven: 7, seventh: 7,
  eight: 8, eighth: 8,
  nine: 9, ninth: 9,
  ten: 10, tenth: 10,
  eleven: 11, eleventh: 11,
  twelve: 12, twelfth: 12,
  fifteen: 15, fifteenth: 15,
  twenty: 20, twentieth: 20,
  thirty: 30, thirtieth: 30,
};

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0, sun: 0,
  monday: 1, mon: 1,
  tuesday: 2, tue: 2, tues: 2,
  wednesday: 3, wed: 3,
  thursday: 4, thu: 4, thur: 4, thurs: 4,
  friday: 5, fri: 5,
  saturday: 6, sat: 6,
};

function parseSpokenNumber(token: string): number | null {
  const clean = token.toLowerCase().replace(/^(\d+)(?:st|nd|rd|th)$/i, '$1').trim();
  if (/^\d+$/.test(clean)) return Number(clean);
  return WORD_NUMBERS[clean] ?? null;
}

function extractTimeHHMM(text: string): string | null {
  const m = text.match(
    /\b(?:at|@|ki|ko|baje)?\s*(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?|morning|evening|night|subah|shaam)?\b/i
  );
  if (!m) return null;
  let hh = Number(m[1]);
  const mm = m[2] ? Number(m[2]) : 0;
  const mod = (m[3] || '').replace(/\./g, '').toLowerCase();
  if (!m[2] && !mod && !/\b(?:at|ki|baje)\s+\d{1,2}\b/i.test(text)) {
    return null;
  }
  if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
  if ((mod === 'pm' || mod === 'evening' || mod === 'night' || mod === 'shaam') && hh < 12) {
    hh += 12;
  } else if ((mod === 'am' || mod === 'morning' || mod === 'subah') && hh === 12) {
    hh = 0;
  }
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

/**
 * Parses natural-language reminders including:
 * - "Remind me after one week to submit my assignment"
 * - "Tomorrow morning at 9 remind me to study"
 * - "Every Monday at 8 AM remind me about college"
 * - "Remind me on the fifth of every month"
 * - "Remind me 10 minutes before my meeting"
 * - "I need to complete this project within seven days"
 * - Multilingual TE/HI/transliterated hints (repu, kal, tarvata, baad, roju, nelaku)
 */
export function parseSmartReminderExpression(
  rawText: string,
  now: Date = new Date()
): SmartReminderParseResult {
  const lower = rawText.trim().toLowerCase();
  // Advance alert: "10 minutes before my meeting"
  let advanceAlertMinutes: number | undefined;
  const beforeMatch = lower.match(
    /\b(\d+|one|two|five|ten|fifteen|twenty|thirty)\s+(?:minutes?|mins?)\s+before\b/i
  );
  if (beforeMatch) {
    advanceAlertMinutes = parseSpokenNumber(beforeMatch[1]) ?? 10;
  }
  const timeStr = extractTimeHHMM(
    beforeMatch ? lower.replace(beforeMatch[0], ' ') : lower
  );

  // Relative delay: "in 30 minutes", "after 10 minutes", "after one week", "within seven days"
  const relMinMatch = lower.match(
    /\b(?:in|after|tarvata|baad)\s+(\d+|one|two|five|ten|fifteen|twenty|thirty)\s*(?:minutes?|mins?|min)\b/i
  );
  if (relMinMatch && !beforeMatch) {
    const mins = parseSpokenNumber(relMinMatch[1]) ?? 10;
    const due = new Date(now.getTime() + mins * 60 * 1000);
    return {
      matched: true,
      title: extractCleanReminderTitle(rawText),
      deadline: getLocalDateString(due),
      startTime: `${String(due.getHours()).padStart(2, '0')}:${String(due.getMinutes()).padStart(2, '0')}`,
      dueAtIso: due.toISOString(),
      delaySeconds: mins * 60,
      recurrence: 'none',
      needsTimeClarification: false,
      needsDayClarification: false,
    };
  }

  const weekMatch = lower.match(
    /\b(?:after|in|within)\s+(\d+|one|two|three|four)\s+weeks?\b|\bnext\s+week\b/i
  );
  const daysMatch = lower.match(
    /\b(?:after|in|within)\s+(\d+|one|two|three|four|five|six|seven|ten|fifteen|thirty)\s+days?\b/i
  );

  // Monthly recurrence: "on the fifth of every month", "5th of every month", "every month on 5"
  const monthlyMatch = lower.match(
    /\b(?:on\s+(?:the\s+)?)?(\d{1,2}(?:st|nd|rd|th)?|first|second|third|fourth|fifth|tenth|fifteenth|twentieth)\s+(?:of\s+)?(?:every\s+month|monthly)\b|\b(?:every\s+month|nelaku)\s+(?:on\s+)?(\d{1,2})\b/i
  );
  if (monthlyMatch) {
    const dayNum = Math.min(
      28,
      Math.max(1, parseSpokenNumber(monthlyMatch[1] || monthlyMatch[2] || '1') ?? 1)
    );
    const target = new Date(now.getFullYear(), now.getMonth(), dayNum);
    if (target.getTime() < new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()) {
      target.setMonth(target.getMonth() + 1);
    }
    const deadline = getLocalDateString(target);
    const dueIso = timeStr
      ? new Date(`${deadline}T${timeStr}:00`).toISOString()
      : undefined;
    return {
      matched: true,
      title: extractCleanReminderTitle(rawText),
      deadline,
      startTime: timeStr ?? undefined,
      dueAtIso: dueIso,
      recurrence: 'monthly',
      recurrenceMonthDay: dayNum,
      advanceAlertMinutes,
      needsTimeClarification: !timeStr,
      needsDayClarification: false,
      clarificationPrompt: !timeStr
        ? `What time on day ${dayNum} of every month should I remind you?`
        : undefined,
    };
  }

  // Weekly recurrence: "every Monday at 8 AM"
  const weeklyMatch = lower.match(
    /\bevery\s+(sunday|sun|monday|mon|tuesday|tue|tues|wednesday|wed|thursday|thu|thur|thurs|friday|fri|saturday|sat)\b/i
  );
  if (weeklyMatch) {
    const targetDay = WEEKDAY_MAP[weeklyMatch[1].toLowerCase()];
    const diff = (targetDay - now.getDay() + 7) % 7 || 7;
    const target = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diff);
    const deadline = getLocalDateString(target);
    return {
      matched: true,
      title: extractCleanReminderTitle(rawText),
      deadline,
      startTime: timeStr ?? undefined,
      dueAtIso: timeStr ? new Date(`${deadline}T${timeStr}:00`).toISOString() : undefined,
      recurrence: 'weekly',
      recurrenceWeekday: targetDay,
      advanceAlertMinutes,
      needsTimeClarification: !timeStr,
      needsDayClarification: false,
      clarificationPrompt: !timeStr
        ? `What time every ${weeklyMatch[1]} should I remind you?`
        : undefined,
    };
  }

  // Week / N-days / Tomorrow / Repu / Kal
  if (weekMatch || daysMatch || /\b(tomorrow|repu|kal)\b/i.test(lower)) {
    let offsetDays = 1;
    if (weekMatch) {
      const wCount = weekMatch[1] ? parseSpokenNumber(weekMatch[1]) ?? 1 : 1;
      offsetDays = wCount * 7;
    } else if (daysMatch) {
      offsetDays = parseSpokenNumber(daysMatch[1]) ?? 7;
    }
    const target = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + offsetDays
    );
    const deadline = getLocalDateString(target);
    return {
      matched: true,
      title: extractCleanReminderTitle(rawText),
      deadline,
      startTime: timeStr ?? undefined,
      dueAtIso: timeStr ? new Date(`${deadline}T${timeStr}:00`).toISOString() : undefined,
      recurrence: 'none',
      advanceAlertMinutes,
      needsTimeClarification: !timeStr,
      needsDayClarification: false,
      clarificationPrompt: !timeStr
        ? `I set the date for ${deadline}. What time should I remind you?`
        : undefined,
    };
  }

  // Ambiguous day expressions like "soon", "someday", "this weekend" without exact date
  if (/\b(remind\s+me|reminder|yaad\s+dilana|remind\s+cheyyi)\b/i.test(lower)) {
    const deadline = getLocalDateString(now);
    return {
      matched: true,
      title: extractCleanReminderTitle(rawText),
      deadline,
      startTime: timeStr ?? undefined,
      dueAtIso: timeStr ? new Date(`${deadline}T${timeStr}:00`).toISOString() : undefined,
      recurrence: /\b(every\s*day|daily|roju)\b/i.test(lower) ? 'daily' : 'none',
      advanceAlertMinutes,
      needsTimeClarification: !timeStr,
      needsDayClarification: false,
      clarificationPrompt: !timeStr ? 'What time should I remind you?' : undefined,
    };
  }

  return {
    matched: false,
    title: rawText.trim(),
    deadline: getLocalDateString(now),
    recurrence: 'none',
    needsTimeClarification: false,
    needsDayClarification: false,
  };
}

function extractCleanReminderTitle(rawText: string): string {
  const cleaned = rawText
    .replace(/\b(?:remind\s+me|set\s+(?:a\s+)?reminder|yaad\s+dilana|remind\s+cheyyi)\b/gi, '')
    .replace(/\b(?:after|in|within|on\s+the)\s+(?:\d+|one|two|three|four|five|six|seven|ten|fifteen|thirty|fifth)\s+(?:days?|weeks?|minutes?|mins?|of\s+every\s+month)\b/gi, '')
    .replace(/\b(?:tomorrow|next\s+week|every\s+(?:day|monday|tuesday|wednesday|thursday|friday|saturday|sunday|month))\b/gi, '')
    .replace(/\b(?:at|@)\s*\d{1,2}(?::\d{2})?\s*(?:am|pm|a\.m\.|p\.m\.)?\b/gi, '')
    .replace(/\b(?:morning|evening|night)\b/gi, '')
    .replace(/^(?:to|about|for)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'Scheduled reminder';
}

/**
 * Generates an editable, rule-based milestone schedule for multi-day goals.
 */
export function generateRuleBasedGoalPlan(params: {
  title: string;
  targetDays: number;
  dailyMinutes?: number;
  startDate?: Date;
}): SmartGoalPlan {
  const start = params.startDate ?? new Date();
  const days = Math.max(1, Math.min(60, Math.round(params.targetDays)));
  const dailyMinutes = params.dailyMinutes ?? 45;
  const goalId = `goal-${Date.now()}`;
  const milestones: GoalMilestoneDraft[] = [];

  for (let i = 0; i < days; i += 1) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const phaseLabel =
      i === 0
        ? 'Setup & Fundamentals'
        : i === days - 1
        ? 'Final Review & Wrap-up'
        : i % 3 === 2
        ? 'Practice & Check Progress'
        : 'Core Milestone';
    milestones.push({
      id: `${goalId}-m${i + 1}`,
      dayNumber: i + 1,
      date: getLocalDateString(d),
      title: `${params.title} — Day ${i + 1}: ${phaseLabel}`,
      durationMinutes: dailyMinutes,
      completed: false,
    });
  }

  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + days - 1);
  return {
    goalId,
    title: params.title,
    targetDays: days,
    deadline: getLocalDateString(end),
    dailyMinutes,
    milestones,
  };
}

/**
 * Shifts missed (overdue incomplete) milestones forward starting today.
 */
export function recoverMissedMilestones(
  milestones: GoalMilestoneDraft[],
  today: Date = new Date()
): GoalMilestoneDraft[] {
  const todayStr = getLocalDateString(today);
  let shiftDayOffset = 0;
  return milestones.map((m) => {
    if (m.completed || m.date >= todayStr) return m;
    const shifted = new Date(
      today.getFullYear(),
      today.getMonth(),
      today.getDate() + shiftDayOffset
    );
    shiftDayOffset += 1;
    return { ...m, date: getLocalDateString(shifted) };
  });
}
