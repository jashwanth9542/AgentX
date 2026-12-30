import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  BookOpen,
  CalendarPlus,
  Download,
  ExternalLink,
  Globe,
  Newspaper,
  Play,
  Printer,
  Search,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { downloadTextFile } from '../../services/autopilotService';
import { exportResearchAsMarkdown } from '../../services/intelligenceCoreService';
import { getLocalDateString } from '../../services/planningService';
import { useAgentX } from '../../state/AgentXContext';

export const SmartWorkspacePanel: React.FC = () => {
  const {
    smartWorkspace,
    dismissSmartWorkspace,
    submitDemoCommand,
    mediaPlayer,
    setActiveNav,
    theme,
    intelligenceAnswer,
    clearIntelligenceAnswer,
    addStudyTask,
    voice,
    pendingBackendApproval,
    resolveBackendApproval,
  } = useAgentX();
  const [ytUrlInput, setYtUrlInput] = useState('');
  const [savedTaskNotice, setSavedTaskNotice] = useState<string | null>(null);

  if (!smartWorkspace) return null;

  const icon =
    smartWorkspace.category === 'video_search' ? (
      <Video className="h-4 w-4 text-rose-400" />
    ) : smartWorkspace.category === 'news' ? (
      <Newspaper className="h-4 w-4 text-amber-300" />
    ) : smartWorkspace.category === 'study_assistant' ? (
      <BookOpen className="h-4 w-4 text-cyan-300" />
    ) : (
      <Globe className="h-4 w-4 text-cyan-300" />
    );

  const categoryLabel =
    smartWorkspace.category === 'video_search'
      ? 'Video Search'
      : smartWorkspace.category === 'news'
      ? 'News'
      : smartWorkspace.category === 'study_assistant'
      ? 'Study Assistant'
      : 'Web Search';

  const handleWatchUrl = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytUrlInput.trim()) return;
    dismissSmartWorkspace();
    void mediaPlayer.loadYouTubeVideo(ytUrlInput.trim());
    setYtUrlInput('');
  };

  return (
    <motion.div
      initial={{ opacity: 0, x: 24, scale: 0.97 }}
      animate={{ opacity: 1, x: 0, scale: 1 }}
      exit={{ opacity: 0, x: 24, scale: 0.97 }}
      transition={{ duration: 0.24 }}
      className="pointer-events-auto flex w-full max-w-lg flex-col gap-3 rounded-2xl border border-white/15 bg-[#0b1020]/90 p-4 text-left text-slate-100 shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          {icon}
          <h2 className="font-display text-sm font-semibold text-white">
            {categoryLabel}
          </h2>
        </div>
        <button
          type="button"
          onClick={() => {
            clearIntelligenceAnswer();
            dismissSmartWorkspace();
          }}
          aria-label="Close Smart Workspace"
          className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {pendingBackendApproval && (
        <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 p-3 text-xs text-amber-100">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">Human Approval Required</span>
            {typeof pendingBackendApproval.riskLevel === 'number' && (
              <span className="rounded-full bg-amber-400/20 px-2 py-0.5 text-[10px] font-semibold">
                Risk Level {pendingBackendApproval.riskLevel}
              </span>
            )}
          </div>
          <p className="mt-1 text-amber-50/90">{pendingBackendApproval.summary}</p>
          <div className="mt-2 space-y-0.5 text-[11px] text-amber-100/80">
            {pendingBackendApproval.actionName && (
              <div>Action: {pendingBackendApproval.actionName}</div>
            )}
            {pendingBackendApproval.provider && (
              <div>Provider: {pendingBackendApproval.provider}</div>
            )}
            {pendingBackendApproval.status && (
              <div>Status: {pendingBackendApproval.status}</div>
            )}
            {pendingBackendApproval.expiresAt && (
              <div>
                Expires: {new Date(pendingBackendApproval.expiresAt).toLocaleString()}
              </div>
            )}
            {pendingBackendApproval.proposedPayload && (
              <pre className="mt-1 max-h-24 overflow-auto rounded-lg bg-black/40 p-2 font-mono-tech text-[10px] text-amber-50">
                {JSON.stringify(pendingBackendApproval.proposedPayload, null, 2)}
              </pre>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void resolveBackendApproval('approve', false)}
              className="rounded-lg bg-emerald-400 px-3 py-1.5 font-semibold text-slate-950 hover:bg-emerald-300"
            >
              Allow Once
            </button>
            {(pendingBackendApproval.riskLevel ?? 3) <= 2 && (
              <button
                type="button"
                onClick={() => void resolveBackendApproval('approve', true)}
                className="rounded-lg border border-emerald-400/40 bg-emerald-500/20 px-3 py-1.5 font-semibold text-emerald-100 hover:bg-emerald-500/30"
              >
                Remember Permission
              </button>
            )}
            <button
              type="button"
              onClick={() => void resolveBackendApproval('reject')}
              className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-white hover:bg-white/20"
            >
              Reject
            </button>
          </div>
        </div>
      )}

      {intelligenceAnswer ? (
        <div className="max-h-[55vh] space-y-2.5 overflow-y-auto pr-1 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-cyan-100">
              {intelligenceAnswer.verificationStatus.replace(/_/g, ' ')}
            </span>
            <span className="text-[11px] text-slate-400">
              {intelligenceAnswer.toolsAndBudget}
            </span>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-400">What I understood</div>
            <p className="text-sm font-medium text-white">{intelligenceAnswer.understood}</p>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-400">Simple explanation</div>
            <p className="text-slate-200">{intelligenceAnswer.simpleExplanation}</p>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-400">Recommended solution</div>
            <p className="text-slate-200">{intelligenceAnswer.recommendedSolution}</p>
          </div>

          <div>
            <div className="text-[11px] font-semibold text-slate-400">Step-by-step plan</div>
            <ol className="mt-1 list-decimal space-y-1 pl-4 text-slate-200">
              {intelligenceAnswer.stepByStepPlan.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          <p className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
            {intelligenceAnswer.limitations}
          </p>

          {intelligenceAnswer.sources.length > 0 && (
            <details className="rounded-xl border border-white/10 bg-black/25 p-2">
              <summary className="cursor-pointer font-medium text-cyan-200">
                Sources ({intelligenceAnswer.sources.length})
              </summary>
              <ul className="mt-1.5 space-y-1">
                {intelligenceAnswer.sources.map((src) => (
                  <li key={src.url}>
                    <a
                      href={src.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-cyan-300 hover:underline"
                    >
                      <span>{src.label}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </li>
                ))}
              </ul>
            </details>
          )}

          <div className="flex flex-wrap gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => voice.speak(intelligenceAnswer.spokenSummary)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <Volume2 className="h-3 w-3 text-cyan-300" />
              Read aloud
            </button>
            <button
              type="button"
              onClick={() => {
                const today = getLocalDateString();
                addStudyTask({
                  title: intelligenceAnswer.understood.slice(0, 80),
                  subject: 'Research Action',
                  priority: 'medium',
                  deadline: today,
                  daySlot: 'Mon',
                  startTime: '10:00',
                  dueAtIso: new Date(`${today}T10:00:00`).toISOString(),
                  reminderEnabled: true,
                  recurrence: 'none',
                  isDemo: false,
                });
                setSavedTaskNotice('Saved to Daily Assistant tasks.');
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <CalendarPlus className="h-3 w-3 text-emerald-300" />
              Save as task
            </button>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  'agentx-research.md',
                  exportResearchAsMarkdown(intelligenceAnswer),
                  'text/markdown'
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <Download className="h-3 w-3 text-sky-300" />
              Export Markdown
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
            >
              <Printer className="h-3 w-3 text-slate-300" />
              Print / PDF
            </button>
          </div>
          {savedTaskNotice && (
            <p className="text-[11px] text-emerald-300">{savedTaskNotice}</p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm font-medium text-white">{smartWorkspace.title}</p>
          {smartWorkspace.note && (
            <p className="text-xs text-slate-300">{smartWorkspace.note}</p>
          )}
        </div>
      )}

      {smartWorkspace.url && (
        <a
          href={smartWorkspace.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-white transition-all hover:brightness-110"
          style={{
            background: `linear-gradient(135deg, rgba(${theme.accentRgb}, 0.6), rgba(${theme.secondaryRgb}, 0.5))`,
          }}
        >
          <ExternalLink className="h-3.5 w-3.5" />
          <span>Open {categoryLabel} Results</span>
        </a>
      )}

      {smartWorkspace.category === 'news' && (
        <div className="space-y-1.5 border-t border-white/10 pt-2.5">
          <span className="text-[11px] text-slate-400">Switch news topic</span>
          <div className="flex flex-wrap gap-1.5">
            {['National', 'International', 'Sports', 'Technology', 'Cricket'].map(
              (topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => submitDemoCommand(`Search ${topic} news`)}
                  className="rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                >
                  {topic}
                </button>
              )
            )}
          </div>
        </div>
      )}

      {smartWorkspace.category === 'video_search' && (
        <form
          onSubmit={handleWatchUrl}
          className="space-y-2 border-t border-white/10 pt-2.5"
        >
          <span className="text-[11px] text-slate-400">
            Have a specific YouTube video link? Paste it to watch inside AgentX:
          </span>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={ytUrlInput}
              onChange={(e) => setYtUrlInput(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-rose-500/25 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/35"
            >
              <Play className="h-3 w-3" />
              <span>Watch</span>
            </button>
          </div>
        </form>
      )}

      {smartWorkspace.category === 'web_search' && smartWorkspace.query && (
        <div className="flex flex-wrap gap-1.5 border-t border-white/10 pt-2.5">
          <button
            type="button"
            onClick={() =>
              submitDemoCommand(`Search ${smartWorkspace.query} on YouTube`)
            }
            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
          >
            <Search className="h-3 w-3" />
            <span>Search on YouTube</span>
          </button>
          <button
            type="button"
            onClick={() =>
              submitDemoCommand(`Search ${smartWorkspace.query} news`)
            }
            className="inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.06] px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
          >
            <Newspaper className="h-3 w-3" />
            <span>News on this topic</span>
          </button>
        </div>
      )}

      {smartWorkspace.category === 'study_assistant' && (
        <div className="flex flex-wrap gap-2 border-t border-white/10 pt-2.5">
          <button
            type="button"
            onClick={() => {
              dismissSmartWorkspace();
              setActiveNav('student-autopilot');
            }}
            className="rounded-xl bg-cyan-500/25 px-3 py-2 text-xs font-medium text-cyan-100 hover:bg-cyan-500/35"
          >
            Open Student Autopilot
          </button>
          <button
            type="button"
            onClick={() => {
              dismissSmartWorkspace();
              setActiveNav('memory');
            }}
            className="rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/20"
          >
            Open Study Memory
          </button>
        </div>
      )}
    </motion.div>
  );
};
