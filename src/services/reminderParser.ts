import { getLocalDateString } from './planningService';
import type { TaskRecurrence } from '../types/autopilot';

export interface ParsedReminderTime {
  valid: boolean;
  missingField?: 'title' | 'time';
  clarificationPrompt?: string;
  title: string;
  deadline: string; // YYYY-MM-DD local
  startTime: string; // HH:MM local
  dueAtIso: string;
  recurrence: TaskRecurrence;
  recurrenceWeekday?: number;
  delaySeconds?: number;
  isRelativeSeconds?: boolean;
}

const SPOKEN_NUMBERS: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  'forty five': 45,
  fifty: 50,
  sixty: 60,
};

const WEEKDAYS: { rx: RegExp; day: number; label: string }[] = [
  { rx: /\bsunday\b/i, day: 0, label: 'Sunday' },
  { rx: /\bmonday\b/i, day: 1, label: 'Monday' },
  { rx: /\btuesday\b/i, day: 2, label: 'Tuesday' },
  { rx: /\bwednesday\b/i, day: 3, label: 'Wednesday' },
  { rx: /\bthursday\b/i, day: 4, label: 'Thursday' },
  { rx: /\bfriday\b/i, day: 5, label: 'Friday' },
  { rx: /\bsaturday\b/i, day: 6, label: 'Saturday' },
];

function replaceSpokenNumbers(text: string): string {
  let out = text;
  for (const [word, num] of Object.entries(SPOKEN_NUMBERS)) {
    out = out.replace(new RegExp(`\\b${word}\\b`, 'gi'), String(num));
  }
  return out;
}

function formatHHMM(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(
    date.getMinutes()
  ).padStart(2, '0')}`;
}

function parseClockTime(text: string): { hour: number; minute: number } | null {
  // Match "6 PM", "9:30 AM", "18:00", "morning 9", "subah 8 baje", "9 ki"
  const ampmMatch = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampmMatch) {
    let h = Number(ampmMatch[1]);
    const m = ampmMatch[2] ? Number(ampmMatch[2]) : 0;
    const mer = ampmMatch[3].toLowerCase();
    if (h >= 1 && h <= 12 && m >= 0 && m <= 59) {
      if (mer === 'pm' && h !== 12) h += 12;
      if (mer === 'am' && h === 12) h = 0;
      return { hour: h, minute: m };
    }
  }

  const hhmm24 = text.match(/\b(\d{1,2}):(\d{2})\b/);
  if (hhmm24) {
    const h = Number(hhmm24[1]);
    const m = Number(hhmm24[2]);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return { hour: h, minute: m };
    }
  }

  const contextual = text.match(
    /\b(morning|subah|evening|shaam|night|raat)\s+(\d{1,2})(?:\s*(?:baje|ki))?\b/i
  );
  if (contextual) {
    let h = Number(contextual[2]);
    const period = contextual[1].toLowerCase();
    if (h >= 1 && h <= 12) {
      if ((period === 'evening' || period === 'shaam' || period === 'night' || period === 'raat') && h < 12) {
        h += 12;
      }
      return { hour: h, minute: 0 };
    }
  }

  const bajeOnly = text.match(/\b(\d{1,2})\s*(?:baje|ki)\b/i);
  if (bajeOnly) {
    const h = Number(bajeOnly[1]);
    if (h >= 0 && h <= 23) {
      return { hour: h, minute: 0 };
    }
  }

  return null;
}

export function isReminderOrAlarmIntent(raw: string): boolean {
  const lower = raw.toLowerCase();
  return /\b(remind|reminder|yaad\s*dil[a-z]*|alarm|timer)\b/i.test(lower);
}

/**
 * Parses English, Telugu-Romanized, and Hindi-Romanized reminder/alarm/timer requests
 * using the caller's local timezone (accepts `now` for deterministic testing).
 */
export function parseNaturalReminder(
  rawText: string,
  now: Date = new Date()
): ParsedReminderTime | null {
  const normalized = replaceSpokenNumbers(
    rawText
      .trim()
      .replace(/\s+/g, ' ')
      .replace(/[.!?।]+$/g, '')
      .trim()
  );
  const lower = normalized.toLowerCase();

  if (!isReminderOrAlarmIntent(normalized)) {
    return null;
  }

  // 1. Relative time: "in 10 minutes", "10 minutes tarvata", "10 minute baad", "timer for 5 minutes"
  const relMatch =
    normalized.match(
      /\b(?:in|for|after)\s+(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\b/i
    ) ||
    normalized.match(
      /\b(\d+)\s*(seconds?|secs?|s|minutes?|mins?|m|hours?|hrs?|h)\s*(?:tarvata|baad)\b/i
    );

  if (relMatch) {
    const amount = Number(relMatch[1]);
    const unit = relMatch[2].toLowerCase();
    const isSec = unit.startsWith('s');
    const isHour = unit.startsWith('h');
    const delaySeconds = isSec ? amount : isHour ? amount * 3600 : amount * 60;

    let title = normalized
      .replace(relMatch[0], '')
      .replace(/^(?:mava|mujhe|hey|please|repu|kal)\s+/gi, '')
      .replace(/\b(?:remind\s+me\s+to|remind\s+me|remind\s+cheyyi|yaad\s+dilana|remind\s+karna|set\s+a\s+timer|set\s+an?\s+alarm)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!title && /\btimer\b/i.test(lower)) {
      title = `${amount}-${isSec ? 'second' : isHour ? 'hour' : 'minute'} timer`;
    }
    if (!title) {
      title = 'Reminder';
    }

    const dueDate = new Date(now.getTime() + delaySeconds * 1000);
    return {
      valid: true,
      title,
      deadline: getLocalDateString(dueDate),
      startTime: formatHHMM(dueDate),
      dueAtIso: dueDate.toISOString(),
      recurrence: 'none',
      delaySeconds,
      isRelativeSeconds: isSec,
    };
  }

  // 2. Recurrence detection ("every day", "every Monday")
  let recurrence: TaskRecurrence = 'none';
  let recurrenceWeekday: number | undefined;
  let weekdayLabel = '';

  if (/\b(every\s*day|daily)\b/i.test(lower)) {
    recurrence = 'daily';
  } else if (/\bevery\b/i.test(lower)) {
    for (const wd of WEEKDAYS) {
      if (wd.rx.test(lower)) {
        recurrence = 'weekly';
        recurrenceWeekday = wd.day;
        weekdayLabel = wd.label;
        break;
      }
    }
  }

  // 3. Tomorrow / Today detection (EN, TE "repu", HI "kal")
  const isTomorrow = /\b(tomorrow|repu|kal)\b/i.test(lower);
  const clock = parseClockTime(normalized);

  // Clean title extraction
  let title = normalized
    .replace(/^(?:mava|mujhe|hey|please)\s+/gi, '')
    .replace(/\b(?:remind\s+me\s+to|remind\s+me|remind\s+cheyyi|yaad\s+dilana|remind\s+karna|set\s+an?\s+alarm\s+for|set\s+an?\s+alarm)\b/gi, '')
    .replace(/\b(?:every\s*day|daily|every\s+(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday)|tomorrow|repu|kal|morning|subah|evening|shaam|night|raat)\b/gi, '')
    .replace(/\b(?:at\s+)?\d{1,2}(?::\d{2})?\s*(?:am|pm)?\s*(?:baje|ki)?\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!title && /\balarm\b/i.test(lower)) {
    title = 'Alarm';
  }

  if (!clock) {
    return {
      valid: false,
      missingField: 'time',
      clarificationPrompt: weekdayLabel
        ? `What time every ${weekdayLabel} should I remind you?`
        : 'When should I remind you?',
      title: title || 'Task reminder',
      deadline: getLocalDateString(now),
      startTime: '',
      dueAtIso: '',
      recurrence,
      recurrenceWeekday,
    };
  }

  const target = new Date(now);
  if (isTomorrow) {
    target.setDate(target.getDate() + 1);
  } else if (recurrence === 'weekly' && recurrenceWeekday !== undefined) {
    const diff = (recurrenceWeekday - target.getDay() + 7) % 7;
    target.setDate(target.getDate() + diff);
  }

  target.setHours(clock.hour, clock.minute, 0, 0);

  // If no explicit date was given and the time already passed today, advance to next occurrence
  if (!isTomorrow && target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + (recurrence === 'weekly' ? 7 : 1));
  }

  return {
    valid: true,
    title: title || 'Reminder',
    deadline: getLocalDateString(target),
    startTime: formatHHMM(target),
    dueAtIso: target.toISOString(),
    recurrence,
    recurrenceWeekday,
  };
}
