/**
 * Timezone-aware recurring schedule calculation & idempotency helpers
 * for AgentX background automations and reminders.
 *
 * Uses built-in Intl.DateTimeFormat (zero external deps, works in Deno & Node).
 */

export interface AutomationScheduleInput {
  trigger_type?: string | null;
  frequency?: string | null;
  execution_time?: string | null;
  cron_expression?: string | null;
  timezone?: string | null;
  end_date?: string | null;
}

export interface LocalParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  weekday: number; // 0=Sun..6=Sat
}

const WEEKDAY_MAP: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

export function safeTimezone(tz: string | null | undefined): string {
  const candidate = (tz ?? 'Asia/Kolkata').trim() || 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'Asia/Kolkata';
  }
}

export function getLocalParts(date: Date, timeZone: string): LocalParts {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    weekday: 'short',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  const hourRaw = Number(get('hour'));
  return {
    year: Number(get('year')),
    month: Number(get('month')),
    day: Number(get('day')),
    hour: hourRaw === 24 ? 0 : hourRaw,
    minute: Number(get('minute')),
    weekday: WEEKDAY_MAP[get('weekday')] ?? 0,
  };
}

function formatYmd(parts: { year: number; month: number; day: number }): string {
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

/**
 * Converts a local wall-clock time in `timeZone` into a UTC Date.
 * Uses iterative offset correction so DST transitions remain accurate.
 */
export function zonedWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string,
): Date {
  const targetAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let guessMs = targetAsUtcMs;
  for (let i = 0; i < 3; i++) {
    const lp = getLocalParts(new Date(guessMs), timeZone);
    const localAsUtcMs = Date.UTC(lp.year, lp.month - 1, lp.day, lp.hour, lp.minute, 0, 0);
    const diff = targetAsUtcMs - localAsUtcMs;
    if (diff === 0) break;
    guessMs += diff;
  }
  return new Date(guessMs);
}

function parseExecutionTime(raw: string | null | undefined): { hour: number; minute: number } {
  const m = String(raw ?? '08:00').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return { hour: 8, minute: 0 };
  const hour = Math.min(23, Math.max(0, Number(m[1])));
  const minute = Math.min(59, Math.max(0, Number(m[2])));
  return { hour, minute };
}

function matchesCronField(field: string, value: number, min: number, max: number): boolean {
  for (const part of field.split(',')) {
    const [rangePart, stepPart] = part.trim().split('/');
    const step = stepPart ? Number(stepPart) : 1;
    if (!Number.isInteger(step) || step <= 0) return false;

    if (rangePart === '*') {
      if ((value - min) % step === 0) return true;
      continue;
    }
    if (rangePart.includes('-')) {
      const [sRaw, eRaw] = rangePart.split('-');
      const s = Number(sRaw);
      const e = Number(eRaw);
      if (Number.isInteger(s) && Number.isInteger(e) && s >= min && e <= max && value >= s && value <= e) {
        if ((value - s) % step === 0) return true;
      }
      continue;
    }
    const exact = Number(rangePart);
    if (Number.isInteger(exact) && value === exact) return true;
  }
  return false;
}

export function computeNextCronDate(
  cronExpr: string,
  timeZone: string,
  afterDate: Date,
): Date | null {
  const fields = cronExpr.trim().split(/\s+/);
  if (fields.length !== 5) return null;
  const [minF, hourF, domF, monF, dowF] = fields;
  const tz = safeTimezone(timeZone);

  // Start at the next full minute strictly after `afterDate`
  let cursorMs = Math.floor(afterDate.getTime() / 60_000) * 60_000 + 60_000;
  // Cap scan to 366 days to stay strictly bounded
  const maxSteps = 366 * 24 * 60;
  for (let i = 0; i < maxSteps; i++) {
    const d = new Date(cursorMs);
    const lp = getLocalParts(d, tz);
    if (
      matchesCronField(monF, lp.month, 1, 12) &&
      matchesCronField(domF, lp.day, 1, 31) &&
      matchesCronField(dowF, lp.weekday, 0, 6) &&
      matchesCronField(hourF, lp.hour, 0, 23) &&
      matchesCronField(minF, lp.minute, 0, 59)
    ) {
      return d;
    }
    // Fast-forward by hour/day when month/dom/dow/hour don't match
    if (!matchesCronField(monF, lp.month, 1, 12) || !matchesCronField(domF, lp.day, 1, 31) || !matchesCronField(dowF, lp.weekday, 0, 6)) {
      const nextDay = zonedWallTimeToUtc(lp.year, lp.month, lp.day + 1, 0, 0, tz);
      cursorMs = Math.max(cursorMs + 60_000, nextDay.getTime());
    } else if (!matchesCronField(hourF, lp.hour, 0, 23)) {
      const nextHour = zonedWallTimeToUtc(lp.year, lp.month, lp.day, lp.hour + 1, 0, tz);
      cursorMs = Math.max(cursorMs + 60_000, nextHour.getTime());
    } else {
      cursorMs += 60_000;
    }
  }
  return null;
}

/**
 * Computes the next UTC execution timestamp strictly after `referenceNow`.
 * Returns `null` for one-time/manual automations or when `end_date` has passed.
 */
export function computeNextAutomationRunAt(
  auto: AutomationScheduleInput,
  referenceNow: Date = new Date(),
): Date | null {
  const triggerType = String(auto.trigger_type ?? 'schedule').toLowerCase();
  const frequency = String(auto.frequency ?? 'daily').toLowerCase();

  // One-time / manual / deadline-only automations do NOT recur.
  if (triggerType === 'manual' || triggerType === 'deadline' || frequency === 'deadline_relative') {
    return null;
  }

  const tz = safeTimezone(auto.timezone);
  let next: Date | null = null;

  if (auto.cron_expression && auto.cron_expression.trim()) {
    next = computeNextCronDate(auto.cron_expression, tz, referenceNow);
  } else if (frequency === 'hourly') {
    next = new Date(Math.floor(referenceNow.getTime() / 3_600_000) * 3_600_000 + 3_600_000);
  } else if (frequency === 'interval') {
    next = new Date(referenceNow.getTime() + 3_600_000);
  } else {
    const { hour, minute } = parseExecutionTime(auto.execution_time);
    const lp = getLocalParts(referenceNow, tz);

    if (frequency === 'daily') {
      const todaySlot = zonedWallTimeToUtc(lp.year, lp.month, lp.day, hour, minute, tz);
      next = todaySlot.getTime() > referenceNow.getTime()
        ? todaySlot
        : zonedWallTimeToUtc(lp.year, lp.month, lp.day + 1, hour, minute, tz);
    } else if (frequency === 'weekdays') {
      for (let offset = 0; offset <= 7; offset++) {
        const candidate = zonedWallTimeToUtc(lp.year, lp.month, lp.day + offset, hour, minute, tz);
        if (candidate.getTime() <= referenceNow.getTime()) continue;
        const clp = getLocalParts(candidate, tz);
        if (clp.weekday >= 1 && clp.weekday <= 5) {
          next = candidate;
          break;
        }
      }
    } else if (frequency === 'weekly') {
      next = zonedWallTimeToUtc(lp.year, lp.month, lp.day + 7, hour, minute, tz);
    } else if (frequency === 'monthly') {
      const nextMonth = lp.month === 12 ? 1 : lp.month + 1;
      const nextYear = lp.month === 12 ? lp.year + 1 : lp.year;
      const maxDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
      const targetDay = Math.min(lp.day, maxDay);
      next = zonedWallTimeToUtc(nextYear, nextMonth, targetDay, hour, minute, tz);
    } else {
      // Custom without cron expression cannot safely recur — do not flood.
      return null;
    }
  }

  if (!next) return null;

  if (auto.end_date) {
    const endDateStr = String(auto.end_date).slice(0, 10);
    const nextYmd = formatYmd(getLocalParts(next, tz));
    if (nextYmd > endDateStr) {
      return null;
    }
  }

  return next;
}

/**
 * Deterministic idempotency key bound to the exact scheduled due slot
 * (NOT the current clock minute), preventing overdue duplicate job floods.
 */
export function buildScheduledJobIdempotencyKey(automationId: string, dueSlotIso: string): string {
  const normalized = new Date(dueSlotIso).toISOString();
  return `sched:${automationId}:${normalized}`;
}

export function computeNextReminderDate(currentIso: string, recurrence: string, timeZone?: string | null): Date | null {
  const base = new Date(currentIso);
  if (Number.isNaN(base.getTime())) return null;
  if (recurrence === 'daily') {
    return new Date(base.getTime() + 86_400_000);
  }
  if (recurrence === 'alternate_days') {
    return new Date(base.getTime() + 2 * 86_400_000);
  }
  if (recurrence === 'weekdays') {
    const tz = safeTimezone(timeZone);
    const lp = getLocalParts(base, tz);
    for (let offset = 1; offset <= 7; offset++) {
      const candidate = zonedWallTimeToUtc(lp.year, lp.month, lp.day + offset, lp.hour, lp.minute, tz);
      const clp = getLocalParts(candidate, tz);
      if (clp.weekday >= 1 && clp.weekday <= 5) return candidate;
    }
    return null;
  }
  if (recurrence === 'weekly') {
    return new Date(base.getTime() + 7 * 86_400_000);
  }
  if (recurrence === 'monthly') {
    const tz = safeTimezone(timeZone);
    const lp = getLocalParts(base, tz);
    const nextMonth = lp.month === 12 ? 1 : lp.month + 1;
    const nextYear = lp.month === 12 ? lp.year + 1 : lp.year;
    const maxDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
    return zonedWallTimeToUtc(nextYear, nextMonth, Math.min(lp.day, maxDay), lp.hour, lp.minute, tz);
  }
  return null;
}

export interface WorkerAutomationGateInput {
  status?: string | null;
  pause_reason?: string | null;
}

export interface WorkerJobGateInput {
  idempotency_key: string;
  is_final_occurrence?: boolean | null;
}

export type WorkerGateDecision =
  | { allowed: true; isFinalOccurrence: boolean }
  | { allowed: false; reason: 'automation_not_found' | 'automation_manually_paused' | 'automation_not_active' };

/**
 * Determines whether the background worker may execute a claimed job.
 *
 * - Active automations: allowed.
 * - One-time / final-occurrence automations paused atomically by the scheduler
 *   (`pause_reason === 'final_schedule_enqueued'`) with a matching scheduled job
 *   (`is_final_occurrence === true` and `sched:` idempotency key): allowed ONCE.
 * - Manually paused automations (or null/error/missing_provider/completed_one_time): BLOCKED.
 */
export function evaluateWorkerAutomationGate(
  auto: WorkerAutomationGateInput | null | undefined,
  job: WorkerJobGateInput,
): WorkerGateDecision {
  if (!auto) {
    return { allowed: false, reason: 'automation_not_found' };
  }
  if (auto.status === 'active') {
    return { allowed: true, isFinalOccurrence: Boolean(job.is_final_occurrence) };
  }
  if (
    auto.status === 'paused' &&
    auto.pause_reason === 'final_schedule_enqueued' &&
    job.is_final_occurrence === true &&
    job.idempotency_key.startsWith('sched:')
  ) {
    return { allowed: true, isFinalOccurrence: true };
  }
  if (auto.status === 'paused' && auto.pause_reason === 'manual') {
    return { allowed: false, reason: 'automation_manually_paused' };
  }
  return { allowed: false, reason: 'automation_not_active' };
}

/**
 * Checks whether an automation action_plan step requires formal human approval,
 * honoring both the step flag and the authoritative TOOL_REGISTRY risk metadata.
 */
export function findSensitiveActionStep(
  plan: Array<{ toolId?: string; requiresApproval?: boolean; title?: string }>,
  getToolMeta?: (toolId: string) => { requiresApprovalByDefault: boolean; riskLevel: number } | undefined,
): { toolId?: string; requiresApproval?: boolean; title?: string } | undefined {
  return plan.find((step) => {
    if (step.requiresApproval === true) return true;
    if (!step.toolId || !getToolMeta) return false;
    const def = getToolMeta(step.toolId);
    return Boolean(def && (def.requiresApprovalByDefault || def.riskLevel >= 3));
  });
}
