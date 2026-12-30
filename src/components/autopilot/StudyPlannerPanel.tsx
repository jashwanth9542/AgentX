import React, { useState } from 'react';
import { Calendar, Check, Download, Edit3, Plus, Trash2 } from 'lucide-react';
import { exportTasksAsIcs } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';
import type { StudyPriority, StudyTask } from '../../types/autopilot';
import { FocusTimerPanel } from '../views/FocusTimerPanel';

const DAYS: StudyTask['daySlot'][] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface StudyPlannerPanelProps {
  tasks: StudyTask[];
  onAddTask: (task: Omit<StudyTask, 'id' | 'createdAt' | 'completed'>) => void;
  onUpdateTask: (id: string, patch: Partial<StudyTask>) => void;
  onDeleteTask: (id: string) => void;
}

export const StudyPlannerPanel: React.FC<StudyPlannerPanelProps> = ({
  tasks,
  onAddTask,
  onUpdateTask,
  onDeleteTask,
}) => {
  const { theme } = useAgentX();

  const [view, setView] = useState<'daily' | 'weekly'>('daily');
  const [selectedDay, setSelectedDay] = useState<StudyTask['daySlot']>('Tue');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('Python');
  const [priority, setPriority] = useState<StudyPriority>('medium');
  const [deadline, setDeadline] = useState('2026-12-30');
  const [daySlot, setDaySlot] = useState<StudyTask['daySlot']>('Tue');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onAddTask({
      title: title.trim(),
      subject: subject.trim() || 'General',
      priority,
      deadline,
      daySlot,
    });
    setTitle('');
  };

  const visibleTasks =
    view === 'daily' ? tasks.filter((t) => t.daySlot === selectedDay) : tasks;

  return (
    <div className="space-y-5">
      {/* Header + View Switcher + ICS Export */}
      <div className="glass-panel flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-base font-semibold text-white">
            Intelligent Study Planner (Local Storage)
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="glass-pill flex rounded-full p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setView('daily')}
              className={`rounded-full px-3 py-1 ${
                view === 'daily' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
            >
              Daily
            </button>
            <button
              type="button"
              onClick={() => setView('weekly')}
              className={`rounded-full px-3 py-1 ${
                view === 'weekly' ? 'bg-white/15 text-white' : 'text-slate-400'
              }`}
            >
              Weekly
            </button>
          </div>

          <button
            type="button"
            onClick={() => exportTasksAsIcs(tasks)}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs text-slate-200 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export .ics</span>
          </button>
        </div>
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleAdd} className="glass-panel space-y-3 rounded-2xl p-4">
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-4">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Study task title..."
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none sm:col-span-2"
          />
          <input
            type="text"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Subject"
            className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
          />
          <select
            value={priority}
            onChange={(e) => setPriority(e.target.value as StudyPriority)}
            aria-label="Priority"
            className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:outline-none"
          >
            <option value="high">High Priority</option>
            <option value="medium">Medium Priority</option>
            <option value="low">Low Priority</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              aria-label="Deadline"
              className="rounded-xl border border-white/10 bg-black/30 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            />
            <select
              value={daySlot}
              onChange={(e) => setDaySlot(e.target.value as StudyTask['daySlot'])}
              aria-label="Day slot"
              className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs text-white focus:outline-none"
            >
              {DAYS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <button
            type="submit"
            disabled={!title.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-35"
            style={{
              background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Task</span>
          </button>
        </div>
      </form>

      {/* Daily Selector Pills */}
      {view === 'daily' && (
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setSelectedDay(d)}
              className={`rounded-full px-3 py-1 text-xs ${
                selectedDay === d
                  ? 'bg-white/15 font-medium text-white'
                  : 'bg-white/[0.03] text-slate-400 hover:text-slate-200'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      )}

      {/* Task List */}
      <div className="space-y-2">
        {visibleTasks.length === 0 ? (
          <div className="glass-panel rounded-2xl p-5 text-center text-xs text-slate-400">
            No study tasks scheduled for this view. Add one above!
          </div>
        ) : (
          visibleTasks.map((task) => (
            <div
              key={task.id}
              className="glass-panel flex items-center justify-between gap-3 rounded-2xl p-3.5"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateTask(task.id, { completed: !task.completed })
                  }
                  aria-label="Toggle completion"
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                    task.completed
                      ? 'border-emerald-400 bg-emerald-500/25 text-emerald-200'
                      : 'border-white/20 bg-black/30'
                  }`}
                >
                  {task.completed && <Check className="h-3.5 w-3.5" />}
                </button>

                {editingId === task.id ? (
                  <div className="flex flex-1 gap-2">
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (editTitle.trim()) {
                          onUpdateTask(task.id, { title: editTitle.trim() });
                        }
                        setEditingId(null);
                      }}
                      className="rounded-lg bg-white/15 px-2.5 py-1 text-xs text-white"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <div className="min-w-0">
                    <p
                      className={`truncate text-xs font-medium ${
                        task.completed
                          ? 'line-through text-slate-500'
                          : 'text-slate-100'
                      }`}
                    >
                      {task.title}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {task.subject} · {task.daySlot} · Due {task.deadline} ·{' '}
                      <span className="uppercase">{task.priority}</span>
                    </p>
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(task.id);
                    setEditTitle(task.title);
                  }}
                  aria-label="Edit task"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteTask(task.id)}
                  aria-label="Delete task"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Integrated Pomodoro Focus Timer */}
      <FocusTimerPanel />
    </div>
  );
};
