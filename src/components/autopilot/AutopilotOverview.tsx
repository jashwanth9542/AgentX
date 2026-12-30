import React from 'react';
import { ArrowRight, BookOpen, Calendar, CheckCircle2, GraduationCap, Sparkles } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { AutopilotTabId, LibraryArtifact, StudyTask } from '../../types/autopilot';
import { FocusTimerPanel } from '../views/FocusTimerPanel';

interface AutopilotOverviewProps {
  tasks: StudyTask[];
  artifacts: LibraryArtifact[];
  onNavigateTab: (tab: AutopilotTabId) => void;
}

export const AutopilotOverview: React.FC<AutopilotOverviewProps> = ({
  tasks,
  artifacts,
  onNavigateTab,
}) => {
  const { theme, smartGreeting, studentProfile, launchMissionInWorkspace } =
    useAgentX();

  const completedCount = tasks.filter((t) => t.completed).length;
  const progressPct =
    tasks.length > 0 ? Math.round((completedCount / tasks.length) * 100) : 0;

  return (
    <div className="space-y-5">
      {/* Hero Greeting + Academic SVG Illustration */}
      <div className="glass-panel flex flex-col justify-between gap-4 rounded-2xl p-5 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <GraduationCap className="h-4 w-4" style={{ color: theme.secondaryHex }} />
            <span>
              {studentProfile.course || 'College Companion'}
              {studentProfile.academicYear ? ` · ${studentProfile.academicYear}` : ''}
            </span>
          </div>
          <h2 className="font-display text-xl font-semibold text-white sm:text-2xl">
            {smartGreeting}
          </h2>
          <p className="text-xs text-slate-400">
            {studentProfile.academicGoals ||
              'Organize deadlines, prepare exams, and track your study flow in Demo Mode.'}
          </p>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => onNavigateTab('exam-prep')}
              className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
              style={{
                background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Prepare My Exam</span>
            </button>
            <button
              type="button"
              onClick={() =>
                launchMissionInWorkspace(
                  'Prepare a complete two-hour Python exam study plan.'
                )
              }
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white"
            >
              <span>Quick Python Demo Mission</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Clean Academic Orbit SVG Illustration */}
        <svg
          viewBox="0 0 120 120"
          className="hidden h-24 w-24 shrink-0 sm:block"
          aria-hidden="true"
        >
          <circle
            cx="60"
            cy="60"
            r="46"
            fill="none"
            stroke={`rgba(${theme.accentRgb}, 0.25)`}
            strokeWidth="1.5"
            strokeDasharray="6 6"
          />
          <circle
            cx="60"
            cy="60"
            r="32"
            fill={`rgba(${theme.secondaryRgb}, 0.1)`}
            stroke={theme.secondaryHex}
            strokeWidth="1.5"
          />
          <path
            d="M42 56 L60 46 L78 56 L60 66 Z"
            fill={theme.accentHex}
            opacity="0.85"
          />
          <path
            d="M48 62 V72 C48 75 72 75 72 72 V62"
            fill="none"
            stroke={theme.secondaryHex}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>

      {/* Study Progress + Upcoming Deadlines */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="glass-panel space-y-3 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <CheckCircle2 className="h-4 w-4" style={{ color: theme.secondaryHex }} />
              Today&apos;s Study Progress
            </span>
            <span className="font-mono-tech text-xs text-slate-300">
              {completedCount}/{tasks.length} tasks ({progressPct}%)
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full transition-all duration-500"
              style={{
                width: `${progressPct}%`,
                background: `linear-gradient(90deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            />
          </div>
          <div className="space-y-1.5 pt-1">
            {tasks.slice(0, 3).map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-1.5 text-xs"
              >
                <span
                  className={
                    t.completed ? 'line-through text-slate-500' : 'text-slate-200'
                  }
                >
                  {t.title}
                </span>
                <span className="font-mono-tech text-[10px] text-slate-400">
                  {t.deadline}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="glass-panel space-y-3 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-xs font-semibold text-white">
              <BookOpen className="h-4 w-4" style={{ color: theme.accentHex }} />
              Recent Learning Materials (Demo)
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('library')}
              className="text-[11px] text-slate-300 hover:text-white"
            >
              View Library →
            </button>
          </div>
          <div className="space-y-1.5">
            {artifacts.slice(0, 3).map((art) => (
              <button
                key={art.id}
                type="button"
                onClick={() => onNavigateTab('library')}
                className="flex w-full items-center justify-between rounded-lg bg-white/[0.03] px-2.5 py-2 text-left text-xs hover:bg-white/[0.06]"
              >
                <span className="truncate text-slate-200">{art.title}</span>
                <span className="font-mono-tech shrink-0 text-[10px] text-slate-400">
                  {art.subject} · .{art.format}
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('study-planner')}
            className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 hover:text-white"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Open Full Study Planner</span>
          </button>
        </div>
      </div>

      {/* Embedded Pomodoro Focus Timer */}
      <FocusTimerPanel />
    </div>
  );
};
