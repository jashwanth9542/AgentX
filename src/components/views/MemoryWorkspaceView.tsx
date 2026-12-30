import React, { useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Plus,
  Search,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { exportMemoriesAsJson } from '../../services/memoryService';
import { useAgentX } from '../../state/AgentXContext';
import type { MemoryCategory } from '../../types/agentx';

const CATEGORIES: { id: 'all' | MemoryCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'academic', label: 'Academic' },
  { id: 'goal', label: 'Goal' },
  { id: 'preference', label: 'Preference' },
  { id: 'note', label: 'Note' },
];

export const MemoryWorkspaceView: React.FC = () => {
  const {
    theme,
    studentProfile,
    memoryEnabled,
    setMemoryEnabled,
    memories,
    addMemory,
    updateMemory,
    deleteMemory,
    clearAllMemories,
  } = useAgentX();

  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('academic');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q)
      );
    });
  }, [memories, categoryFilter, query]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    addMemory({ title: newTitle, content: newContent, category: newCategory });
    setNewTitle('');
    setNewContent('');
  };

  const handleExport = () => {
    const json = exportMemoriesAsJson(studentProfile, memories);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `agentx-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const startEdit = (id: string, title: string, content: string) => {
    setEditingId(id);
    setEditTitle(title);
    setEditContent(content);
  };

  const saveEdit = (id: string) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    updateMemory(id, { title: editTitle.trim(), content: editContent.trim() });
    setEditingId(null);
  };

  return (
    <div className="space-y-5">
      {/* Local Storage Privacy Notice + Global Toggle */}
      <div className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: theme.secondaryHex }}
          />
          <div className="text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-white">Local Browser Storage Only.</span>{' '}
            Memories stay on this browser. Camera, screen, and microphone streams are never stored.
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={memoryEnabled}
          onClick={() => setMemoryEnabled(!memoryEnabled)}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
            memoryEnabled
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
              : 'border-white/10 bg-white/5 text-slate-400'
          }`}
        >
          Memory: {memoryEnabled ? 'Enabled' : 'Paused'}
        </button>
      </div>

      {/* Add New Memory */}
      <form onSubmit={handleAdd} className="glass-panel space-y-3 rounded-2xl p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-medium text-white">Add Memory</h2>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
            aria-label="Memory category"
            className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 focus:outline-none"
          >
            <option value="academic">Academic</option>
            <option value="goal">Goal</option>
            <option value="preference">Preference</option>
            <option value="note">Note</option>
          </select>
        </div>

        <input
          type="text"
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Memory title (e.g., Data Structures Exam)"
          className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
        />

        <div className="flex gap-2">
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Details you want AgentX to remember..."
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newTitle.trim() || !newContent.trim()}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-35"
            style={{
              background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Save</span>
          </button>
        </div>
      </form>

      {/* Search, Filter & Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search local memories..."
            className="w-full rounded-xl border border-white/10 bg-black/30 py-2 pr-3 pl-8 text-xs text-white placeholder-slate-500 focus:border-white/25 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleExport}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-slate-200 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export JSON</span>
          </button>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              disabled={memories.length === 0}
              className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-rose-300 hover:bg-rose-500/15 disabled:opacity-35"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear All</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  clearAllMemories();
                  setConfirmClear(false);
                }}
                className="rounded-xl bg-rose-500/25 px-3 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/35"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="rounded-xl bg-white/10 px-2.5 py-2 text-xs text-slate-300"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${
              categoryFilter === cat.id
                ? 'bg-white/15 font-medium text-white'
                : 'bg-white/[0.03] text-slate-400 hover:text-slate-200'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Memory List */}
      <div className="space-y-2.5">
        {filtered.length === 0 ? (
          <div className="glass-panel rounded-2xl p-5 text-center text-xs text-slate-400">
            No memories match your filter. Add a memory above to persist it locally.
          </div>
        ) : (
          filtered.map((mem) => (
            <div
              key={mem.id}
              className={`glass-panel rounded-2xl p-3.5 transition-opacity ${
                mem.enabled ? 'opacity-100' : 'opacity-55'
              }`}
            >
              {editingId === mem.id ? (
                <div className="space-y-2">
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full rounded-lg border border-white/15 bg-black/40 px-2.5 py-1.5 text-xs text-white focus:outline-none"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="rounded-lg px-2.5 py-1 text-xs text-slate-400 hover:text-white"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => saveEdit(mem.id)}
                      className="rounded-lg bg-white/15 px-3 py-1 text-xs font-medium text-white"
                    >
                      Save
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-sm font-medium text-white">
                        {mem.title}
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-slate-300 uppercase">
                        {mem.category}
                      </span>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-300">
                      {mem.content}
                    </p>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => updateMemory(mem.id, { enabled: !mem.enabled })}
                      className="rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                    >
                      {mem.enabled ? 'On' : 'Off'}
                    </button>
                    <button
                      type="button"
                      onClick={() => startEdit(mem.id, mem.title, mem.content)}
                      aria-label="Edit memory"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteMemory(mem.id)}
                      aria-label="Delete memory"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
