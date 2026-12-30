import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  CalendarCheck,
  Check,
  Clock,
  Maximize2,
  Minimize2,
  Play,
  Plus,
  Repeat,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  generateDailyBriefing,
  generateDeterministicSchedule,
  getLocalDateString,
  isTaskOverdue,
  parseTimeToMinutes,
  type DeterministicScheduleResult,
} from '../../services/planningService';
import {
  generateRuleBasedGoalPlan,
  recoverMissedMilestones,
  type SmartGoalPlan,
} from '../../services/smartPlannerService';
import { useAgentX } from '../../state/AgentXContext';
import type { StudyPriority, TaskRecurrence } from '../../types/autopilot';

type DailyTab = 'overview' | 'tasks' | 'goals' | 'timeline';

export const DailyAssistantWorkspace: React.FC = () => {
  const {
    studyTasks,
    addStudyTask,
    updateStudyTask,
    deleteStudyTask,
    reminders,
    setDailyAssistantOpen,
    setCompanionMood,
    voice,
    theme,
  } = useAgentX();

  const [tab, setTab] = useState<DailyTab>('overview');
  const [now, setNow] = useState(() => new Date());
  const [quickTitle, setQuickTitle] = useState('');
  const [quickDate, setQuickDate] = useState(() => getLocalDateString());
  const [quickTime, setQuickTime] = useState('');
  const [quickPriority] = useState<StudyPriority>('medium');
  const [quickRecurrence, setQuickRecurrence] = useState<TaskRecurrence>('none');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [autoPlan, setAutoPlan] = useState<DeterministicScheduleResult | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalDays, setGoalDays] = useState(7);
  const [goalDailyMins, setGoalDailyMins] = useState(45);
  const [goalPlan, setGoalPlan] = useState<SmartGoalPlan | null>(null);
  const [goalSavedNotice, setGoalSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const personalTasks = useMemo(
    () => studyTasks.filter((t) => !t.isDemo),
    [studyTasks]
  );
  const demoTestTask = useMemo(
    () =>
      studyTasks.find(
        (t) => t.isDemo && !t.completed && t.title.includes('30-second test')
      ) ?? null,
    [studyTasks]
  );

  const demoCountdownSec = useMemo(() => {
    if (!demoTestTask?.dueAtIso) return null;
    const diff = Math.ceil(
      (new Date(demoTestTask.dueAtIso).getTime() - now.getTime()) / 1000
    );
    return Math.max(0, diff);
  }, [demoTestTask, now]);

  const briefing = useMemo(
    () => generateDailyBriefing(personalTasks, now),
    [personalTasks, now]
  );

  const pendingTasks = useMemo(
    () => personalTasks.filter((t) => !t.completed),
    [personalTasks]
  );
  const completedTasks = useMemo(
    () => personalTasks.filter((t) => t.completed),
    [personalTasks]
  );
  const overdueTasks = useMemo(
    () => pendingTasks.filter((t) => isTaskOverdue(t, now)),
    [pendingTasks, now]
  );
  const recurringTasks = useMemo(
    () =>
      pendingTasks.filter(
        (t) => t.recurrence === 'daily' || t.recurrence === 'weekly'
      ),
    [pendingTasks]
  );
  const upcomingReminders = useMemo(
    () =>
      pendingTasks.filter(
        (t) => t.reminderEnabled && !isTaskOverdue(t, now)
      ),
    [pendingTasks, now]
  );

  const timelineTasks = useMemo(() => {
    const today = getLocalDateString(now);
    return [...personalTasks]
      .filter((t) => !t.deadline || t.deadline === today)
      .sort(
        (a, b) =>
          (parseTimeToMinutes(a.startTime) ?? 9999) -
          (parseTimeToMinutes(b.startTime) ?? 9999)
      );
  }, [personalTasks, now]);

  const totalCount = personalTasks.length;
  const progressPct =
    totalCount > 0 ? Math.round((completedTasks.length / totalCount) * 100) : 0;

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;

    let dueAtIso: string | undefined;
    if (quickDate && quickTime) {
      const [hh, mm] = quickTime.split(':').map(Number);
      const d = new Date(`${quickDate}T00:00:00`);
      d.setHours(hh || 9, mm || 0, 0, 0);
      dueAtIso = d.toISOString();
    }

    addStudyTask({
      title,
      subject: 'Daily Assistant',
      priority: quickPriority,
      deadline: quickDate || getLocalDateString(),
      daySlot: 'Mon',
      startTime: quickTime || undefined,
      dueAtIso,
      reminderEnabled: Boolean(quickTime),
      recurrence: quickRecurrence,
      isDemo: false,
    });
    setQuickTitle('');
    setQuickTime('');
    setQuickRecurrence('none');
    setCompanionMood('happy');
  };

  const handleStart30SecDemo = () => {
    const due = new Date(Date.now() + 30_000);
    const hh = String(due.getHours()).padStart(2, '0');
    const mm = String(due.getMinutes()).padStart(2, '0');
    addStudyTask({
      title: '30-second test reminder (Demo)',
      subject: 'Demo Test',
      priority: 'high',
      deadline: getLocalDateString(due),
      daySlot: 'Mon',
      startTime: `${hh}:${mm}`,
      dueAtIso: due.toISOString(),
      reminderEnabled: true,
      isDemo: true,
    });
    voice.speak('30-second demonstration reminder set.');
  };

  const handleRunAutoPlan = () => {
    setCompanionMood('focused');
    const plan = generateDeterministicSchedule({
      tasks: pendingTasks,
      targetDate: getLocalDateString(now),
    });
    setAutoPlan(plan);
  };

  const handleApproveAutoPlan = () => {
    if (!autoPlan) return;
    autoPlan.scheduledTasks.forEach((t) => {
      updateStudyTask(t.id, {
        startTime: t.startTime,
        endTime: t.endTime,
        deadline: t.deadline,
        durationMinutes: t.durationMinutes,
      });
    });
    setAutoPlan(null);
    setCompanionMood('celebrating');
    voice.speak('Approved and saved your rule-based daily schedule.');
  };

  const handleToggleComplete = (taskId: string) => {
    const t = studyTasks.find((x) => x.id === taskId);
    if (!t) return;
    if (!t.completed) {
      reminders.completeTaskOrAdvanceRecurring(t);
      const remainingAfter = personalTasks.filter(
        (x) => !x.completed && x.id !== taskId
      ).length;
      setCompanionMood(remainingAfter === 0 ? 'celebrating' : 'happy');
    } else {
      updateStudyTask(taskId, { completed: false });
    }
  };

  const saveReschedule = (taskId: string) => {
    if (!rescheduleTime && !rescheduleDate) {
      setRescheduleId(null);
      return;
    }
    const targetDate = rescheduleDate || getLocalDateString();
    let dueAtIso: string | undefined;
    if (rescheduleTime) {
      const [hh, mm] = rescheduleTime.split(':').map(Number);
      const d = new Date(`${targetDate}T00:00:00`);
      d.setHours(hh || 9, mm || 0, 0, 0);
      dueAtIso = d.toISOString();
    }
    updateStudyTask(taskId, {
      deadline: targetDate,
      startTime: rescheduleTime || undefined,
      dueAtIso,
      reminderTriggeredAt: undefined,
      snoozedUntil: undefined,
      followUpDismissedAt: undefined,
      reminderEnabled: Boolean(rescheduleTime),
    });
    setRescheduleId(null);
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.24 }}
      className={`pointer-events-auto flex w-full flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#0b1020]/92 p-4 text-left text-sm text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
        isExpanded ? 'max-h-[82vh] max-w-4xl' : 'max-h-[68vh] max-w-2xl'
      }`}
    >
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <CalendarCheck className="h-4 w-4 text-cyan-300" />
          <h2 className="font-display text-sm font-semibold text-white">
            Daily Assistant
          </h2>
          <span className="font-mono-tech rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
            {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => voice.speak(briefing.spokenSummary)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/12"
          >
            <Play className="h-3 w-3 text-cyan-300" />
            <span>Read Briefing</span>
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            aria-label={isExpanded ? 'Compact view' : 'Expand view'}
            title={isExpanded ? 'Compact view' : 'Expand view'}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            {isExpanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setDailyAssistantOpen(false)}
            aria-label="Close Daily Assistant"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Tabs + Progress */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1">
          {(['overview', 'tasks', 'goals', 'timeline'] as DailyTab[]).map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize ${
                tab === id
                  ? 'bg-cyan-500/25 text-cyan-100'
                  : 'bg-white/[0.05] text-slate-400 hover:text-white'
              }`}
            >
              {id}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-300">
          <span>
            {completedTasks.length}/{totalCount} done ({progressPct}%)
          </span>
          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full bg-emerald-400 transition-all"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
              <div className="text-[10px] text-slate-400">Pending</div>
              <div className="text-base font-bold text-white">{pendingTasks.length}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
              <div className="text-[10px] text-slate-400">Overdue</div>
              <div className="text-base font-bold text-amber-300">{overdueTasks.length}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
              <div className="text-[10px] text-slate-400">Upcoming</div>
              <div className="text-base font-bold text-cyan-300">{upcomingReminders.length}</div>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/40 p-2.5">
              <div className="text-[10px] text-slate-400">Recurring</div>
              <div className="text-base font-bold text-violet-300">{recurringTasks.length}</div>
            </div>
          </div>

          <div className="rounded-xl border border-white/10 bg-black/35 p-3">
            <div className="text-[11px] font-semibold text-white">
              Today&apos;s Briefing · {briefing.dateLabel}
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">
              {briefing.spokenSummary}
            </p>
          </div>

          {/* 30-Second Hackathon Demo Reminder + Notification Status */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/25 bg-amber-500/10 px-3 py-2">
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold text-amber-200">
                <Bell className="h-3.5 w-3.5" />
                <span>30-Second Test Reminder (Demo)</span>
              </div>
              {demoTestTask && demoCountdownSec !== null ? (
                <p className="font-mono-tech text-[11px] text-amber-100">
                  Fires in {demoCountdownSec}s...
                </p>
              ) : (
                <p className="text-[10px] text-slate-300">
                  Demonstrates live countdown, spoken alert, completion, and progress.
                </p>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleStart30SecDemo}
                className="rounded-lg bg-amber-400/25 px-3 py-1.5 text-[11px] font-semibold text-amber-100 hover:bg-amber-400/35"
              >
                Start 30s Demo
              </button>
              {reminders.notificationPermission !== 'granted' && (
                <button
                  type="button"
                  onClick={() => void reminders.requestNotificationPermission()}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1.5 text-[10px] text-slate-200 hover:bg-white/20"
                >
                  Enable Alerts
                </button>
              )}
            </div>
          </div>

          {/* Rule-Based Auto-Plan Day */}
          <div className="space-y-2 rounded-xl border border-white/10 bg-black/35 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Sparkles className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
                <span>Automatic Day Planner (Rule-Based)</span>
              </div>
              <button
                type="button"
                onClick={handleRunAutoPlan}
                className="rounded-lg bg-cyan-500/25 px-3 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
              >
                Propose Schedule
              </button>
            </div>

            {autoPlan && (
              <div className="space-y-2 border-t border-white/10 pt-2">
                {autoPlan.conflicts.length > 0 && (
                  <p className="text-[11px] text-amber-300">
                    Conflict detected: {autoPlan.conflicts[0].overlapWindow}
                  </p>
                )}
                <div className="max-h-28 space-y-1 overflow-y-auto">
                  {autoPlan.scheduledTasks.map((t) => (
                    <div
                      key={t.id}
                      className="flex justify-between rounded bg-white/[0.05] px-2 py-1 text-[11px]"
                    >
                      <span className="truncate">{t.title}</span>
                      <span className="font-mono-tech text-cyan-200">
                        {t.startTime}–{t.endTime}
                      </span>
                    </div>
                  ))}
                </div>
                {autoPlan.unscheduledTasks.length > 0 && (
                  <p className="text-[10px] text-amber-200">
                    Could not fit: {autoPlan.unscheduledTasks.map((t) => t.title).join(', ')}
                  </p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleApproveAutoPlan}
                    className="rounded-lg bg-emerald-500/30 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/40"
                  >
                    Approve &amp; Save Plan
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoPlan(null)}
                    className="rounded-lg bg-white/10 px-3 py-1 text-[11px] text-slate-300"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tasks & Quick Add Tab */}
      {tab === 'tasks' && (
        <div className="space-y-3">
          <form onSubmit={handleQuickAdd} className="grid gap-2 rounded-xl border border-white/10 bg-black/40 p-2.5 sm:grid-cols-6">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              placeholder="Quick add task or reminder..."
              className="rounded-lg border border-white/10 bg-[#0c1021] px-2.5 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none sm:col-span-2"
            />
            <input
              type="date"
              value={quickDate}
              onChange={(e) => setQuickDate(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0c1021] px-2 py-1.5 text-xs text-white"
            />
            <input
              type="time"
              value={quickTime}
              onChange={(e) => setQuickTime(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#0c1021] px-2 py-1.5 text-xs text-white"
            />
            <select
              value={quickRecurrence}
              onChange={(e) => setQuickRecurrence(e.target.value as TaskRecurrence)}
              className="rounded-lg border border-white/10 bg-[#0c1021] px-2 py-1.5 text-xs text-white"
            >
              <option value="none">Once</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-500/25 px-3 py-1.5 text-xs font-semibold text-cyan-100 hover:bg-cyan-500/35"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>

          {personalTasks.length === 0 ? (
            <p className="py-6 text-center text-slate-400">
              No personal tasks yet. Add one above or say &ldquo;Remind me in 10 minutes&rdquo;.
            </p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {personalTasks.map((t) => {
                const overdue = isTaskOverdue(t, now);
                return (
                  <div
                    key={t.id}
                    className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-black/35 px-3 py-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleComplete(t.id)}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            t.completed
                              ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                              : 'border-white/25'
                          }`}
                        >
                          {t.completed && <Check className="h-3 w-3" />}
                        </span>
                        <span
                          className={`truncate font-medium ${
                            t.completed ? 'text-slate-500 line-through' : 'text-white'
                          }`}
                        >
                          {t.title}
                        </span>
                      </button>

                      <div className="flex items-center gap-1.5 text-[10px]">
                        {t.recurrence && t.recurrence !== 'none' && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-violet-500/20 px-1.5 py-0.5 text-violet-200">
                            <Repeat className="h-2.5 w-2.5" />
                            {t.recurrence}
                          </span>
                        )}
                        {overdue && (
                          <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-amber-200">
                            Overdue
                          </span>
                        )}
                        <span className="font-mono-tech text-slate-400">
                          {t.deadline} {t.startTime || ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleId(t.id);
                            setRescheduleDate(t.deadline);
                            setRescheduleTime(t.startTime || '');
                          }}
                          className="rounded bg-white/10 px-1.5 py-0.5 text-slate-200 hover:bg-white/20"
                        >
                          Edit
                        </button>
                        {confirmDeleteId === t.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              deleteStudyTask(t.id);
                              setConfirmDeleteId(null);
                            }}
                            className="rounded bg-rose-500/35 px-1.5 py-0.5 text-rose-100"
                          >
                            Confirm
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(t.id)}
                            aria-label={`Delete ${t.title}`}
                            className="text-slate-500 hover:text-rose-300"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {rescheduleId === t.id && (
                      <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-1.5">
                        <input
                          type="date"
                          value={rescheduleDate}
                          onChange={(e) => setRescheduleDate(e.target.value)}
                          className="rounded border border-white/15 bg-[#0c1021] px-2 py-0.5 text-[11px] text-white"
                        />
                        <input
                          type="time"
                          value={rescheduleTime}
                          onChange={(e) => setRescheduleTime(e.target.value)}
                          className="rounded border border-white/15 bg-[#0c1021] px-2 py-0.5 text-[11px] text-white"
                        />
                        <button
                          type="button"
                          onClick={() => saveReschedule(t.id)}
                          className="rounded bg-cyan-500/30 px-2 py-0.5 text-[11px] text-cyan-100"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleId(null)}
                          className="rounded bg-white/10 px-2 py-0.5 text-[11px] text-slate-300"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Timeline Tab */}
      {tab === 'timeline' && (
        <div className="max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {timelineTasks.length === 0 ? (
            <p className="py-6 text-center text-slate-400">
              No tasks scheduled for today yet.
            </p>
          ) : (
            timelineTasks.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/35 px-3 py-2"
              >
                <div className="flex items-center gap-2">
                  <Clock className="h-3.5 w-3.5 text-cyan-300" />
                  <span className="font-mono-tech text-[11px] text-cyan-200">
                    {t.startTime || 'Anytime'}
                    {t.endTime ? `–${t.endTime}` : ''}
                  </span>
                  <span
                    className={
                      t.completed ? 'text-slate-500 line-through' : 'text-white'
                    }
                  >
                    {t.title}
                  </span>
                </div>
                <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] capitalize text-slate-300">
                  {t.priority}
                </span>
              </div>
            ))
          )}
        </div>
      )}

      {/* GOALS TAB */}
      {tab === 'goals' && (
        <div className="space-y-3">
          <div className="space-y-2 rounded-xl border border-white/10 bg-white/[0.03] p-3">
            <div className="text-xs font-semibold text-cyan-300">
              Smart Goal Planner
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
              <input
                type="text"
                value={goalTitle}
                onChange={(e) => setGoalTitle(e.target.value)}
                placeholder="e.g., Complete Python in seven days"
                className="sm:col-span-2 rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white placeholder-slate-500"
              />
              <input
                type="number"
                min={1}
                max={60}
                value={goalDays}
                onChange={(e) => setGoalDays(Number(e.target.value) || 7)}
                aria-label="Goal days"
                className="rounded-xl border border-white/15 bg-black/35 px-3 py-1.5 text-xs text-white"
              />
              <button
                type="button"
                onClick={() => {
                  if (!goalTitle.trim()) return;
                  setGoalSavedNotice(null);
                  setGoalPlan(
                    generateRuleBasedGoalPlan({
                      title: goalTitle.trim(),
                      targetDays: goalDays,
                      dailyMinutes: goalDailyMins,
                    })
                  );
                }}
                className="rounded-xl bg-cyan-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-cyan-300"
              >
                Generate Milestones
              </button>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-slate-300">
              <span>Daily time (min):</span>
              <input
                type="number"
                min={15}
                max={240}
                step={15}
                value={goalDailyMins}
                onChange={(e) => setGoalDailyMins(Number(e.target.value) || 45)}
                className="w-16 rounded-lg border border-white/15 bg-black/35 px-2 py-1 text-white"
              />
            </div>
          </div>

          {goalPlan && (
            <div className="space-y-2 rounded-xl border border-white/10 bg-black/25 p-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">{goalPlan.title}</div>
                  <div className="text-[11px] text-slate-400">
                    {goalPlan.milestones.filter((m) => m.completed).length}/
                    {goalPlan.milestones.length} milestones · Target deadline{' '}
                    {goalPlan.deadline}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setGoalPlan((prev) =>
                        prev
                          ? {
                              ...prev,
                              milestones: recoverMissedMilestones(prev.milestones),
                            }
                          : null
                      )
                    }
                    className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-100 hover:bg-amber-500/25"
                  >
                    Recover Missed
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      goalPlan.milestones.forEach((m) => {
                        addStudyTask({
                          title: m.title,
                          subject: goalPlan.title,
                          priority: 'medium',
                          deadline: m.date,
                          daySlot: 'Mon',
                          startTime: '09:00',
                          dueAtIso: new Date(`${m.date}T09:00:00`).toISOString(),
                          reminderEnabled: true,
                          recurrence: 'none',
                          goalId: goalPlan.goalId,
                          isDemo: false,
                        });
                      });
                      setGoalSavedNotice(
                        `Confirmed & saved ${goalPlan.milestones.length} milestone reminders.`
                      );
                      voice.speak(
                        `Saved ${goalPlan.milestones.length} milestone reminders for ${goalPlan.title}.`
                      );
                    }}
                    className="rounded-lg bg-emerald-400 px-2.5 py-1 text-[11px] font-semibold text-slate-950 hover:bg-emerald-300"
                  >
                    Confirm &amp; Save Reminders
                  </button>
                </div>
              </div>

              {goalSavedNotice && (
                <p className="text-[11px] text-emerald-300">{goalSavedNotice}</p>
              )}

              <div className="max-h-44 space-y-1.5 overflow-y-auto">
                {goalPlan.milestones.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5"
                  >
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={m.completed}
                        onChange={() =>
                          setGoalPlan((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  milestones: prev.milestones.map((item) =>
                                    item.id === m.id
                                      ? { ...item, completed: !item.completed }
                                      : item
                                  ),
                                }
                              : null
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-emerald-400"
                      />
                      <span className={m.completed ? 'line-through text-slate-500' : 'text-slate-100'}>
                        {m.title}
                      </span>
                    </label>
                    <span className="font-mono-tech text-[10px] text-cyan-200">
                      {m.date}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <p className="text-[10px] text-slate-400">
        Stored locally in your browser. Browser-only alarms may not run when the browser is closed or suspended.
      </p>
    </motion.div>
  );
};
