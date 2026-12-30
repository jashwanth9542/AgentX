/**
 * Deterministic approval-intent detection, structured proposal parsing,
 * and pre-approval argument validation.
 *
 * Ensures explicit user requests for approval before an external write action
 * ALWAYS create a genuine pending Approval Centre record bound to the exact
 * validated payload — never relying solely on conversational confirmation.
 */

export interface CalendarProposalResult {
  ok: true;
  args: {
    summary: string;
    start: string;
    end: string;
    timezone: string;
    description?: string;
  };
}

export interface CalendarProposalMissing {
  ok: false;
  missing: string[];
}

const EXAMPLE_QUERY_RE =
  /\b(example|sample|template|how\s+(?:do\s+i|to|does)|explain|what\s+is|show\s+me\s+how|format\s+(?:of|for)|tutorial)\b/i;

const EXPLICIT_APPROVAL_RE =
  /\b(request\s+(?:my\s+)?approval|ask\s+(?:for\s+)?(?:my\s+)?approval|require\s+(?:my\s+)?approval|await\s+(?:my\s+)?approval|before\s+(?:creating|sending|updating|deleting|posting|publishing|sharing|scheduling|executing)|show\s+me\s+the\s+proposed|with\s+(?:my\s+)?(?:explicit\s+)?approval|pending\s+approval)\b/i;

const BARE_CONVERSATIONAL_YES_RE =
  /^\s*(yes|yep|yeah|ok|okay|sure|confirm|confirmed|approve|approved|go\s+ahead|do\s+it|proceed|send\s+it|create\s+it)[\s.!]*$/i;

const CALENDAR_ACTION_RE =
  /\b(google\s+calendar|calendar\s+event|event\s+titled|schedule\s+(?:a\s+)?(?:meeting|event))\b/i;

export function isInformationalExampleQuery(command: string): boolean {
  return EXAMPLE_QUERY_RE.test(command) && !EXPLICIT_APPROVAL_RE.test(command);
}

export function isConversationalApprovalReply(command: string): boolean {
  return BARE_CONVERSATIONAL_YES_RE.test(command);
}

export function detectExplicitApprovalRequest(command: string): boolean {
  if (!command.trim()) return false;
  if (isConversationalApprovalReply(command)) return false;
  if (EXAMPLE_QUERY_RE.test(command) && !/\b(before\s+(?:creating|sending|updating|deleting)|titled\s+)/i.test(command)) {
    return false;
  }
  return EXPLICIT_APPROVAL_RE.test(command);
}

function to24Hour(hourRaw: number, minRaw: number, meridiem?: string): { hour: number; minute: number } | null {
  if (!Number.isInteger(hourRaw) || !Number.isInteger(minRaw) || minRaw < 0 || minRaw > 59) return null;
  let hour = hourRaw;
  if (meridiem) {
    const m = meridiem.toLowerCase();
    if (hour < 1 || hour > 12) return null;
    if (m === 'pm' && hour !== 12) hour += 12;
    if (m === 'am' && hour === 12) hour = 0;
  } else if (hour < 0 || hour > 23) {
    return null;
  }
  return { hour, minute: minRaw };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getTzInfo(command: string, fallbackTz: string): { timezone: string; offset: string } {
  if (/\b(ist|india|asia\/kolkata)\b/i.test(command) || fallbackTz === 'Asia/Kolkata') {
    return { timezone: 'Asia/Kolkata', offset: '+05:30' };
  }
  if (/\b(utc|gmt)\b/i.test(command) || fallbackTz === 'UTC') {
    return { timezone: 'UTC', offset: 'Z' };
  }
  return { timezone: fallbackTz || 'Asia/Kolkata', offset: '+05:30' };
}

function localDateParts(date: Date, offset: string): { year: number; month: number; day: number } {
  const shiftMs = offset === '+05:30' ? 330 * 60_000 : 0;
  const shifted = new Date(date.getTime() + shiftMs);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

/**
 * Extracts a strictly validated calendar.createEvent proposal from natural
 * language when Gemini skips tool calling on an explicit approval request.
 * Never fabricates missing title, date, or time ranges.
 */
export function extractCalendarEventProposal(
  command: string,
  nowUtc: Date = new Date(),
  fallbackTimezone = 'Asia/Kolkata',
): CalendarProposalResult | CalendarProposalMissing {
  if (!CALENDAR_ACTION_RE.test(command)) {
    return { ok: false, missing: ['calendar_intent'] };
  }

  const missing: string[] = [];

  // Title extraction: quoted first, else "titled <...> (for|on|tomorrow|today|from|at|.)"
  let title = '';
  const quotedTitle = command.match(/\b(?:titled|named|called)\s+["'“]([^"'”]{1,200})["'”]/i);
  if (quotedTitle) {
    title = quotedTitle[1].trim();
  } else {
    const unquoted = command.match(
      /\b(?:titled|named|called)\s+(.+?)(?:\s+(?:for\s+(?:today|tomorrow|\d{4}-\d{2}-\d{2})|on\s+(?:today|tomorrow|\d{4}-\d{2}-\d{2})|today|tomorrow|from\s+\d|at\s+\d)|[.,;]|$)/i,
    );
    if (unquoted) title = unquoted[1].trim();
  }
  if (!title) missing.push('title');

  const { timezone, offset } = getTzInfo(command, fallbackTimezone);

  // Date extraction: YYYY-MM-DD | tomorrow | today
  let dateStr = '';
  const isoDate = command.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (isoDate) {
    dateStr = isoDate[1];
  } else if (/\btomorrow\b/i.test(command)) {
    const base = localDateParts(nowUtc, offset);
    const d = new Date(Date.UTC(base.year, base.month - 1, base.day + 1));
    dateStr = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  } else if (/\btoday\b/i.test(command)) {
    const base = localDateParts(nowUtc, offset);
    dateStr = `${base.year}-${pad2(base.month)}-${pad2(base.day)}`;
  }
  if (!dateStr) missing.push('date');

  // Time range extraction: "from 5 PM to 6 PM" / "17:00 to 18:00" / "5:30 PM - 6:30 PM"
  const rangeMatch = command.match(
    /(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|–)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i,
  );
  let startIso = '';
  let endIso = '';
  if (rangeMatch && dateStr) {
    const startMer = rangeMatch[3] ?? rangeMatch[6];
    const endMer = rangeMatch[6] ?? rangeMatch[3];
    const startHm = to24Hour(Number(rangeMatch[1]), Number(rangeMatch[2] ?? '0'), startMer);
    const endHm = to24Hour(Number(rangeMatch[4]), Number(rangeMatch[5] ?? '0'), endMer);
    if (startHm && endHm) {
      startIso = `${dateStr}T${pad2(startHm.hour)}:${pad2(startHm.minute)}:00${offset}`;
      endIso = `${dateStr}T${pad2(endHm.hour)}:${pad2(endHm.minute)}:00${offset}`;
      const startMs = Date.parse(startIso);
      const endMs = Date.parse(endIso);
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        startIso = '';
        endIso = '';
      }
    }
  }
  if (!startIso || !endIso) missing.push('time_range');

  if (missing.length > 0) {
    return { ok: false, missing };
  }

  return {
    ok: true,
    args: {
      summary: title.slice(0, 200),
      start: startIso,
      end: endIso,
      timezone,
    },
  };
}

export function validateToolArgumentsForApproval(
  toolId: string,
  args: Record<string, unknown>,
): { ok: true; normalizedArgs: Record<string, unknown> } | { ok: false; reason: string } {
  if (!args || typeof args !== 'object' || Array.isArray(args)) {
    return { ok: false, reason: 'Tool arguments must be a JSON object.' };
  }

  if (toolId === 'calendar.createEvent' || toolId === 'meet.create') {
    const summary = String(args.summary ?? '').trim();
    const start = String(args.start ?? '').trim();
    const end = String(args.end ?? '').trim();
    const startMs = Date.parse(start);
    const endMs = Date.parse(end);
    if (!summary) return { ok: false, reason: 'Event summary/title is required before requesting approval.' };
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      return { ok: false, reason: 'Valid ISO-8601 start and end timestamps are required before requesting approval.' };
    }
    if (endMs <= startMs) {
      return { ok: false, reason: 'Event end time must be after start time.' };
    }
    return {
      ok: true,
      normalizedArgs: {
        ...args,
        summary: summary.slice(0, 200),
        start,
        end,
        timezone: typeof args.timezone === 'string' && args.timezone.trim() ? args.timezone.trim() : 'Asia/Kolkata',
      },
    };
  }

  if (toolId === 'calendar.updateEvent' || toolId === 'calendar.deleteEvent') {
    const eventId = String(args.eventId ?? '').trim();
    if (!eventId) return { ok: false, reason: 'Calendar eventId is required before requesting approval.' };
    if (toolId === 'calendar.updateEvent' && args.start && args.end) {
      const startMs = Date.parse(String(args.start));
      const endMs = Date.parse(String(args.end));
      if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
        return { ok: false, reason: 'Updated event start/end timestamps must be valid with end after start.' };
      }
    }
    return { ok: true, normalizedArgs: { ...args, eventId } };
  }

  if (toolId === 'gmail.send') {
    const to = String(args.to ?? '').trim();
    const subject = String(args.subject ?? '').trim();
    const body = String(args.body ?? '').trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { ok: false, reason: 'Valid recipient email address is required before requesting approval.' };
    }
    if (!subject) return { ok: false, reason: 'Email subject is required before requesting approval.' };
    if (!body) return { ok: false, reason: 'Email body is required before requesting approval.' };
    return { ok: true, normalizedArgs: { ...args, to, subject, body } };
  }

  if (toolId === 'slack.sendMessage') {
    if (!String(args.channel ?? '').trim() || !String(args.text ?? '').trim()) {
      return { ok: false, reason: 'Slack channel and message text are required before requesting approval.' };
    }
  }

  if (toolId === 'discord.sendMessage') {
    if (!String(args.channelId ?? '').trim() || !String(args.content ?? '').trim()) {
      return { ok: false, reason: 'Discord channelId and content are required before requesting approval.' };
    }
  }

  if (toolId === 'telegram.sendNotification') {
    if (!String(args.chatId ?? '').trim() || !String(args.text ?? '').trim()) {
      return { ok: false, reason: 'Telegram chatId and text are required before requesting approval.' };
    }
  }

  if (toolId === 'whatsapp.sendApprovedMessage') {
    if (!String(args.toPhoneE164 ?? '').trim() || !String(args.templateName ?? '').trim()) {
      return { ok: false, reason: 'Recipient phone number and templateName are required before requesting approval.' };
    }
  }

  return { ok: true, normalizedArgs: args };
}
