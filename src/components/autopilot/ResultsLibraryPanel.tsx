import React, { useMemo, useState } from 'react';
import { Download, FolderOpen, Search, Trash2 } from 'lucide-react';
import { downloadTextFile } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';
import type { LibraryArtifact } from '../../types/autopilot';

interface ResultsLibraryPanelProps {
  artifacts: LibraryArtifact[];
  onDeleteArtifact: (id: string) => void;
}

export const ResultsLibraryPanel: React.FC<ResultsLibraryPanelProps> = ({
  artifacts,
  onDeleteArtifact,
}) => {
  const { theme } = useAgentX();

  const [query, setQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const subjects = useMemo(() => {
    const unique = new Set(artifacts.map((a) => a.subject));
    return ['all', ...Array.from(unique)];
  }, [artifacts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return artifacts.filter((a) => {
      if (subjectFilter !== 'all' && a.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.subject.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
      );
    });
  }, [artifacts, subjectFilter, query]);

  const active = filtered.find((a) => a.id === selectedId) ?? filtered[0] ?? null;

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4" style={{ color: theme.accentHex }} />
          <h2 className="font-display text-base font-semibold text-white">
            Unified Results Library
          </h2>
        </div>
        <span className="font-mono-tech text-[10px] text-slate-400 uppercase">
          Local Demo Library ({artifacts.length})
        </span>
      </div>

      {/* Search & Subject Filter */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search study materials..."
            className="w-full rounded-xl border border-white/10 bg-black/30 py-2 pr-3 pl-8 text-xs text-white placeholder-slate-500 focus:outline-none"
          />
        </div>

        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          aria-label="Filter by subject"
          className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-white focus:outline-none"
        >
          {subjects.map((sub) => (
            <option key={sub} value={sub}>
              {sub === 'all' ? 'All Subjects' : sub}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-400">No study materials match your filter.</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          <div className="space-y-1.5">
            {filtered.map((art) => (
              <div
                key={art.id}
                className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                  active?.id === art.id
                    ? 'border-white/25 bg-white/10 text-white'
                    : 'border-white/[0.06] bg-black/25 text-slate-300'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedId(art.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="truncate font-medium">{art.title}</div>
                  <div className="text-[10px] text-slate-400">
                    {art.subject} · {art.createdAt} · {art.missionId}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteArtifact(art.id)}
                  aria-label="Delete artifact"
                  className="ml-2 rounded p-1 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          {active && (
            <div className="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-black/35 p-3.5 lg:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <div>
                  <h3 className="text-xs font-semibold text-white">{active.title}</h3>
                  <span className="text-[10px] text-slate-400">
                    {active.category} · Mission {active.missionId} · Demo Material
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    downloadTextFile(
                      `${active.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${active.format}`,
                      active.content,
                      active.format === 'md' ? 'text/markdown' : 'text/plain'
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/20"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .{active.format}</span>
                </button>
              </div>

              <pre className="font-mono-tech max-h-56 overflow-y-auto whitespace-pre-wrap text-[11px] leading-relaxed text-slate-300">
                {active.content}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
