import React, { useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  Calendar,
  Check,
  Download,
  Edit3,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEMO_CLARIFICATION_QUESTION,
  DEMO_PLAN_MY_DAY_REQUEST,
  createDemoScheduleProposal,
  detectScheduleConflicts,
  exportScheduleAsIcs,
  getLocalDateString,
  validateTaskTimeRange,
} from '../../services/planningService';
import { useAgentX } from '../../state/AgentXContext';
import type { StudyPriority } from '../../types/autopilot';
import type { ScheduleProposal } from '../../types/planning';

interface PlanMyDayWorkspaceProps {
  onClose: () => void;
}

export const PlanMyDayWorkspace: React.FC<PlanMyDayWorkspaceProps> = ({
  onClose,
}) => {
  const {
    theme,
    studyTasks,
    addStudyTask,
    addMultipleStudyTasks,
    updateStudyTask,
    deleteStudyTask,
    reorderStudyTask,
    clearDemoStudyTasks,
    reminders,
    setCompanionMood,
  } = useAgentX();

  // Guided Demo State
  const [demoStage, setDemoStage] = useState<'idle' | 'clarify' | 'proposal' | 'saved'>('idle');
  const [proposal, setProposal] = useState<ScheduleProposal | null>(null);
  const [demoNotice, setDemoNotice] = useState<string | null>(null);
  const approvedProposalIdsRef = useRef<Set<string>>(new Set());

  // Add Task Form State
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('Python');
  const [newStart, setNewStart] = useState('19:30');
  const [newEnd, setNewEnd] = useState('20:30');
  const [newPriority, setNewPriority] = useState<StudyPriority>('medium');
  const [formError, setFormError] = useState<string | null>(null);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editStart, setEditStart] = useState('14:00');
  const [editEnd, setEditEnd] = useState('15:00');

  const conflicts = useMemo(
    () => detectScheduleConflicts(studyTasks),
    [studyTasks]
  );

  const proposalConflicts = useMemo(() => {
    if (!proposal) return [];
    const activeExisting = studyTasks.filter((t) => !t.completed);
    return detectScheduleConflicts([...activeExisting, ...proposal.tasks]);
  }, [proposal, studyTasks]);

  const activeDemoTasks = useMemo(
    () => studyTasks.filter((t) => !t.completed && t.isDemo === true),
    [studyTasks]
  );

  const handleStartGuidedDemo = () => {
    setDemoStage('clarify');
    setCompanionMood('curious');
  };

  const handlePickDuration = (choice: string) => {
    const nextProposal = createDemoScheduleProposal(choice);
    setProposal(nextProposal);
    setDemoStage('proposal');
    setCompanionMood('happy');
  };

  const handleApproveProposal = () => {
    if (!proposal) return;
    if (approvedProposalIdsRef.current.has(proposal.id)) return;
    approvedProposalIdsRef.current.add(proposal.id);
    addMultipleStudyTasks(proposal.tasks);
    setDemoStage('saved');
    setProposal(null);
    setDemoNotice(null);
    setCompanionMood('celebrating');
  };

  const handleResetDemo = () => {
    clearDemoStudyTasks();
    approvedProposalIdsRef.current.clear();
    setProposal(null);
    setDemoNotice(null);
    setDemoStage('idle');
    reminders.dismissReminder();
    reminders.dismissFollowUp();
  };

  const handleTriggerDemoReminder = () => {
    setDemoNotice(null);
    const target = activeDemoTasks[0];
    if (!target) {
      setDemoNotice('No incomplete demo tasks remain. Reset Demo to test again.');
      return;
    }
    window.setTimeout(() => {
      reminders.triggerReminderForTask(target, true);
    }, 1200);
  };

  const handleTriggerDemoFollowUp = () => {
    setDemoNotice(null);
    const target = activeDemoTasks[0];
    if (!target) {
      setDemoNotice('No incomplete demo tasks remain. Reset Demo to test again.');
      return;
    }
    reminders.triggerFollowUpForTask(target, true);
  };

  const handleAddTask = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!newTitle.trim()) {
      setFormError('Please enter a task title.');
      return;
    }
    const validation = validateTaskTimeRange(newStart, newEnd);
    if (!validation.valid) {
      setFormError(validation.error || 'Invalid time range.');
      return;
    }

    addStudyTask({
      title: newTitle.trim(),
      subject: newSubject.trim() || 'Study',
      priority: newPriority,
      deadline: getLocalDateString(),
      daySlot: 'Tue',
      startTime: newStart,
      endTime: newEnd,
      durationMinutes: validation.durationMinutes,
      reminderEnabled: true,
      isDemo: false,
    });
    setNewTitle('');
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.3, ease: 'easeOut' }}
      className="pointer-events-auto flex max-h-[68vh] w-full max-w-lg flex-col gap-3 overflow-y-auto rounded-2xl border border-white/15 bg-[#0c0e18]/86 p-4 text-left shadow-2xl backdrop-blur-xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-sm font-semibold text-white">
            Plan My Day Workspace
          </h2>
          <span className="font-mono-tech rounded bg-white/10 px-1.5 py-0.5 text-[9px] text-slate-300 uppercase">
            Local + Demo
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => exportScheduleAsIcs(studyTasks)}
            title="Export valid .ics calendar"
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/20"
          >
            <Download className="h-3 w-3" />
            <span>.ics</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Plan My Day workspace"
            className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Guided Plan My Day Demo */}
      <div className="space-y-2.5 rounded-xl border border-white/10 bg-white/[0.03] p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-white">
            <Sparkles className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
            Guided Plan My Day (Simulated Demo)
          </span>
          {demoStage !== 'idle' && (
            <button
              type="button"
              onClick={handleResetDemo}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              Reset Demo
            </button>
          )}
        </div>

        {demoStage === 'idle' && (
          <div className="space-y-2">
            <p className="text-[11px] italic text-slate-300">
              “{DEMO_PLAN_MY_DAY_REQUEST}”
            </p>
            <button
              type="button"
              onClick={handleStartGuidedDemo}
              className="rounded-xl px-3.5 py-1.5 text-xs font-semibold text-white"
              style={{
                background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            >
              Start Guided Demo
            </button>
          </div>
        )}

        {demoStage === 'clarify' && (
          <div className="space-y-2">
            <p className="text-xs text-slate-200">
              {DEMO_CLARIFICATION_QUESTION.question}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {DEMO_CLARIFICATION_QUESTION.suggestedOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => handlePickDuration(opt)}
                  className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-white hover:bg-white/20"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {demoStage === 'proposal' && proposal && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-300">{proposal.summary}</p>
            <div className="space-y-1">
              {proposal.tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between rounded-lg bg-black/35 px-2.5 py-1.5 text-[11px]"
                >
                  <span className="text-white">{t.title}</span>
                  <span className="font-mono-tech text-slate-400">
                    {t.startTime}–{t.endTime}
                  </span>
                </div>
              ))}
            </div>
            {proposalConflicts.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-500/15 p-2 text-[11px] text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Overlaps existing schedule: {proposalConflicts[0].taskATitle} &amp;{' '}
                  {proposalConflicts[0].taskBTitle} ({proposalConflicts[0].overlapWindow})
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleApproveProposal}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/25 px-3.5 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/35"
            >
              <Check className="h-3.5 w-3.5" />
              Approve &amp; Save Schedule
            </button>
          </div>
        )}

        {demoStage === 'saved' && (
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={activeDemoTasks.length === 0}
                onClick={handleTriggerDemoReminder}
                className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/30 disabled:opacity-40"
              >
                Test Demo Reminder (1s)
              </button>
              <button
                type="button"
                disabled={activeDemoTasks.length === 0}
                onClick={handleTriggerDemoFollowUp}
                className="rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-40"
              >
                Test Missed-Task Follow-Up
              </button>
            </div>
            {demoNotice && <p className="text-[11px] text-amber-300">{demoNotice}</p>}
          </div>
        )}
      </div>

      {/* Real Conflict Detection Warning */}
      {conflicts.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 p-2.5 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <div>
            <strong>Schedule Conflict Detected:</strong> {conflicts[0].taskATitle} &amp;{' '}
            {conflicts[0].taskBTitle} ({conflicts[0].overlapWindow})
          </div>
        </div>
      )}

      {/* Add Real Local Task */}
      <form onSubmit={handleAddTask} className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Add a task..."
            className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          <div className="flex gap-1.5">
            <input
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="Subject"
              className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
            <select
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as StudyPriority)}
              aria-label="Task priority"
              className="rounded-lg border border-white/10 bg-slate-900 px-2 py-1.5 text-xs text-white focus:outline-none"
            >
              <option value="high">High</option>
              <option value="medium">Med</option>
              <option value="low">Low</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs text-slate-300">
            <input
              type="time"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              aria-label="Start time"
              className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
            />
            <span>to</span>
            <input
              type="time"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              aria-label="End time"
              className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-xs text-white"
            />
          </div>

          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/25"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>

        {formError && <p className="text-[11px] text-amber-300">{formError}</p>}
      </form>

      {/* Unified Task Timeline */}
      <div className="space-y-1.5">
        {studyTasks.map((task, idx) => (
          <div
            key={task.id}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/35 px-3 py-2 text-xs"
          >
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const next = !task.completed;
                  updateStudyTask(task.id, { completed: next });
                  if (next) setCompanionMood('celebrating');
                }}
                aria-label="Toggle task complete"
                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                  task.completed
                    ? 'border-emerald-400 bg-emerald-500/30 text-emerald-200'
                    : 'border-white/25'
                }`}
              >
                {task.completed && <Check className="h-3 w-3" />}
              </button>

              <div className="min-w-0 flex-1">
                {editingTaskId === task.id ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="min-w-[120px] flex-1 rounded border border-white/15 bg-black/50 px-2 py-0.5 text-xs text-white focus:outline-none"
                    />
                    <input
                      type="time"
                      value={editStart}
                      onChange={(e) => setEditStart(e.target.value)}
                      className="rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[11px] text-white"
                    />
                    <input
                      type="time"
                      value={editEnd}
                      onChange={(e) => setEditEnd(e.target.value)}
                      className="rounded border border-white/15 bg-black/50 px-1.5 py-0.5 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const res = validateTaskTimeRange(editStart, editEnd);
                        if (!res.valid || !editTitle.trim()) return;
                        updateStudyTask(task.id, {
                          title: editTitle.trim(),
                          startTime: editStart,
                          endTime: editEnd,
                          durationMinutes: res.durationMinutes,
                        });
                        setEditingTaskId(null);
                      }}
                      className="rounded bg-emerald-500/25 px-2 py-0.5 text-[11px] text-emerald-200"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate font-medium ${
                          task.completed ? 'line-through text-slate-500' : 'text-white'
                        }`}
                      >
                        {task.title}
                      </span>
                      {task.isDemo && (
                        <span className="rounded bg-white/10 px-1 text-[9px] text-slate-400 uppercase">
                          Demo
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tech text-[10px] text-slate-400">
                      {task.startTime && task.endTime
                        ? `${task.startTime}–${task.endTime}`
                        : task.deadline}{' '}
                      · {task.subject} · {task.priority}
                    </div>
                  </>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setEditingTaskId(task.id);
                  setEditTitle(task.title);
                  setEditStart(task.startTime || '14:00');
                  setEditEnd(task.endTime || '15:00');
                }}
                aria-label="Edit task"
                className="rounded p-1 text-slate-400 hover:text-white"
              >
                <Edit3 className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => reorderStudyTask(task.id, 'up')}
                aria-label="Move task up"
                className="rounded p-1 text-slate-400 hover:text-white disabled:opacity-25"
              >
                <ArrowUp className="h-3 w-3" />
              </button>
              <button
                type="button"
                disabled={idx === studyTasks.length - 1}
                onClick={() => reorderStudyTask(task.id, 'down')}
                aria-label="Move task down"
                className="rounded p-1 text-slate-400 hover:text-white disabled:opacity-25"
              >
                <ArrowDown className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() =>
                  updateStudyTask(task.id, {
                    reminderEnabled: !task.reminderEnabled,
                  })
                }
                aria-label="Toggle reminder"
                className={`rounded p-1 ${
                  task.reminderEnabled ? 'text-amber-300' : 'text-slate-500'
                }`}
              >
                <Bell className="h-3 w-3" />
              </button>
              <button
                type="button"
                onClick={() => deleteStudyTask(task.id)}
                aria-label="Delete task"
                className="rounded p-1 text-slate-400 hover:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          </div>
        ))}
      </div>

      <p className="text-[10px] leading-snug text-slate-500">
        Note: Browser reminders fire reliably only while AgentX is open and active.
      </p>
    </motion.div>
  );
};
