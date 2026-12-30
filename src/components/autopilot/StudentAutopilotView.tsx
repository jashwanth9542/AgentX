import React, { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Code2,
  FolderOpen,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { AutopilotTabId } from '../../types/autopilot';
import { AutopilotOverview } from './AutopilotOverview';
import { CodingCompanionPanel } from './CodingCompanionPanel';
import { ExamPrepPanel } from './ExamPrepPanel';
import { NotesStudioPanel } from './NotesStudioPanel';
import { QuizMasterPanel } from './QuizMasterPanel';
import { ResultsLibraryPanel } from './ResultsLibraryPanel';
import { StudyPlannerPanel } from './StudyPlannerPanel';

const TABS: { id: AutopilotTabId; label: string; icon: React.ReactNode }[] = [
  { id: 'overview', label: 'Overview', icon: <LayoutDashboard className="h-3.5 w-3.5" /> },
  { id: 'exam-prep', label: 'Exam Prep', icon: <GraduationCap className="h-3.5 w-3.5" /> },
  { id: 'notes-studio', label: 'Notes Studio', icon: <BookOpen className="h-3.5 w-3.5" /> },
  { id: 'study-planner', label: 'Study Planner', icon: <Calendar className="h-3.5 w-3.5" /> },
  { id: 'quiz-master', label: 'Quiz Master', icon: <HelpCircle className="h-3.5 w-3.5" /> },
  { id: 'coding-companion', label: 'Coding', icon: <Code2 className="h-3.5 w-3.5" /> },
  { id: 'library', label: 'Library', icon: <FolderOpen className="h-3.5 w-3.5" /> },
];

export const StudentAutopilotView: React.FC = () => {
  const {
    theme,
    studyTasks: tasks,
    addStudyTask: handleAddTask,
    updateStudyTask: handleUpdateTask,
    deleteStudyTask: handleDeleteTask,
    libraryArtifacts: artifacts,
    deleteLibraryArtifact: handleDeleteArtifact,
  } = useAgentX();

  const [activeTab, setActiveTab] = useState<AutopilotTabId>('overview');

  return (
    <div className="space-y-5">
      {/* Sub-Navigation Tabs */}
      <div
        className="glass-panel flex flex-wrap items-center gap-1.5 rounded-2xl p-2"
        role="tablist"
        aria-label="Student Autopilot Sections"
      >
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
                active
                  ? 'text-white shadow-sm'
                  : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-200'
              }`}
              style={
                active
                  ? {
                      background: `linear-gradient(135deg, rgba(${theme.accentRgb}, 0.35), rgba(${theme.secondaryRgb}, 0.25))`,
                      border: `1px solid rgba(${theme.accentRgb}, 0.45)`,
                    }
                  : undefined
              }
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      {activeTab === 'overview' && (
        <AutopilotOverview
          tasks={tasks}
          artifacts={artifacts}
          onNavigateTab={setActiveTab}
        />
      )}
      {activeTab === 'exam-prep' && <ExamPrepPanel />}
      {activeTab === 'notes-studio' && <NotesStudioPanel />}
      {activeTab === 'study-planner' && (
        <StudyPlannerPanel
          tasks={tasks}
          onAddTask={handleAddTask}
          onUpdateTask={handleUpdateTask}
          onDeleteTask={handleDeleteTask}
        />
      )}
      {activeTab === 'quiz-master' && <QuizMasterPanel />}
      {activeTab === 'coding-companion' && <CodingCompanionPanel />}
      {activeTab === 'library' && (
        <ResultsLibraryPanel
          artifacts={artifacts}
          onDeleteArtifact={handleDeleteArtifact}
        />
      )}
    </div>
  );
};
