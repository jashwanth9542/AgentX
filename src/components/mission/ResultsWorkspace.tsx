import React, { useState } from 'react';
import { Download, FileText } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { ArtifactCategory, MissionArtifact } from '../../types/mission';

const CATEGORY_LABELS: Record<ArtifactCategory, string> = {
  study_schedule: 'Study Schedule',
  study_notes: 'Study Notes',
  quiz: 'Generated Quiz',
  research_summary: 'Research Summary',
  document: 'Document',
  source_reference: 'Source References',
};

export const ResultsWorkspace: React.FC<{ artifacts: MissionArtifact[] }> = ({
  artifacts,
}) => {
  const { theme } = useAgentX();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const activeArtifact =
    artifacts.find((a) => a.id === selectedId) ?? artifacts[0] ?? null;

  const handleDownload = (artifact: MissionArtifact) => {
    const mime = artifact.format === 'md' ? 'text/markdown' : 'text/plain';
    const blob = new Blob([artifact.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${artifact.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${artifact.format}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="glass-panel space-y-3 rounded-2xl p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4" style={{ color: theme.accentHex }} />
          <h2 className="font-display text-sm font-semibold text-white">
            Results Workspace
          </h2>
        </div>
        <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
          Simulated Demo Artifacts
        </span>
      </div>

      {artifacts.length === 0 ? (
        <p className="text-xs text-slate-400">
          Deliverables (study schedule, notes, quiz, research summary, checklist, and references) will appear here once the Demo Mission completes.
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Artifact List */}
          <div className="space-y-1.5">
            {artifacts.map((art) => {
              const selected = activeArtifact?.id === art.id;
              return (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setSelectedId(art.id)}
                  className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                    selected
                      ? 'border-white/25 bg-white/10 text-white'
                      : 'border-white/[0.06] bg-black/25 text-slate-300 hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-medium">{art.title}</div>
                    <div className="text-[10px] text-slate-400">
                      {CATEGORY_LABELS[art.category]} · .{art.format}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Preview & Download */}
          {activeArtifact && (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-black/35 p-3.5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <div>
                  <h3 className="text-xs font-semibold text-white">
                    {activeArtifact.title}
                  </h3>
                  <span className="text-[10px] text-slate-400">
                    {CATEGORY_LABELS[activeArtifact.category]} · Simulated Demo Output
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownload(activeArtifact)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .{activeArtifact.format}</span>
                </button>
              </div>

              <pre className="font-mono-tech max-h-56 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-slate-300">
                {activeArtifact.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
