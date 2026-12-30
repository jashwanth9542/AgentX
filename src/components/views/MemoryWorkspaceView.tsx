import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { exportMemoriesAsJson } from '../../services/memoryService';
import { isSupabaseConfigured } from '../../services/supabaseClient';
import { useAgentX } from '../../state/AgentXContext';
import type { MemoryCategory } from '../../types/agentx';

const CATEGORIES: { id: 'all' | MemoryCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'academic', label: 'Academic' },
  { id: 'goal', label: 'Goal' },
  { id: 'preference', label: 'Preference' },
  { id: 'note', label: 'Note' },
];

const DEFAULT_ROUTINE_SLUGS = [
  { slug: 'start_study_mode', name: 'Start Study Mode', trigger: 'Start study mode' },
  { slug: 'start_my_day', name: 'Start My Day', trigger: 'Start my day' },
  { slug: 'start_work_mode', name: 'Start Work Mode', trigger: 'Start work mode' },
  { slug: 'focus_mode', name: 'Focus Mode', trigger: 'Focus mode' },
  { slug: 'take_a_break', name: 'Take a Break', trigger: 'Take a break' },
  {
    slug: 'exam_preparation_mode',
    name: 'Exam Preparation Mode',
    trigger: 'Exam preparation mode',
  },
  { slug: 'coding_mode', name: 'Coding Mode', trigger: 'Coding mode' },
];

export const MemoryWorkspaceView: React.FC = () => {
  const {
    theme,
    authSession,
    studentProfile,
    memoryEnabled,
    setMemoryEnabled,
    memories,
    addMemory,
    updateMemory,
    deleteMemory,
    clearAllMemories,
    backendMemories,
    refreshBackendMemories,
    createBackendMemory,
    updateBackendMemory,
    deleteBackendMemory,
    clearBackendMemories,
    backendRoutines,
    routineTemplates,
    refreshBackendRoutines,
    executeBackendRoutine,
    cancelBackendRoutine,
    toggleBackendRoutine,
    createBackendRoutine,
    deleteBackendRoutine,
  } = useAgentX();

  const isCloud = authSession?.mode === 'authenticated' && isSupabaseConfigured();

  const [tab, setTab] = useState<'memories' | 'routines'>('memories');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');
  const [newTitle, setNewTitle] = useState('');
  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('academic');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [routineName, setRoutineName] = useState('');
  const [routineTrigger, setRoutineTrigger] = useState('');
  const [routineCommand, setRoutineCommand] = useState('');
  const [previewRoutineId, setPreviewRoutineId] = useState<string | null>(null);

  useEffect(() => {
    if (isCloud) {
      void refreshBackendMemories(query);
    }
  }, [isCloud, query, refreshBackendMemories]);

  useEffect(() => {
    if (isCloud && tab === 'routines') {
      void refreshBackendRoutines();
    }
  }, [isCloud, refreshBackendRoutines, tab]);

  const activeItems = useMemo(() => {
    if (isCloud) {
      const q = query.trim().toLowerCase();
      return backendMemories
        .map((m) => ({
          id: m.id,
          title: m.key,
          content: m.value,
          category: (m.category as MemoryCategory) || 'note',
          enabled: true,
        }))
        .filter((m) => {
          if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
          if (!q) return true;
          return (
            m.title.toLowerCase().includes(q) ||
            m.content.toLowerCase().includes(q)
          );
        });
    }
    const q = query.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q)
      );
    });
  }, [backendMemories, categoryFilter, isCloud, memories, query]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim() || !newContent.trim()) return;
    setStatusNotice(null);
    if (isCloud) {
      const res = await createBackendMemory({
        category: newCategory,
        key: newTitle.trim(),
        value: newContent.trim(),
      });
      if (!res.ok) {
        setStatusNotice(res.error || 'Could not save cloud memory.');
        return;
      }
      setStatusNotice('Saved to your cloud memory.');
    } else {
      addMemory({ title: newTitle, content: newContent, category: newCategory });
    }
    setNewTitle('');
    setNewContent('');
  };

  const handleExport = () => {
    const exportList = isCloud
      ? activeItems.map((item) => ({
          id: item.id,
          title: item.title,
          content: item.content,
          category: item.category,
          enabled: true,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        }))
      : memories;
    const json = exportMemoriesAsJson(studentProfile, exportList);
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

  const saveEdit = async (id: string, category: string) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    if (isCloud) {
      const res = await updateBackendMemory({
        memoryId: id,
        category,
        key: editTitle.trim(),
        value: editContent.trim(),
      });
      if (!res.ok) {
        setStatusNotice(res.error || 'Failed to update cloud memory.');
        return;
      }
    } else {
      updateMemory(id, { title: editTitle.trim(), content: editContent.trim() });
    }
    setEditingId(null);
  };

  const handleCreateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routineName.trim() || !routineTrigger.trim() || !routineCommand.trim()) return;
    const res = await createBackendRoutine({
      name: routineName.trim(),
      triggerPhrase: routineTrigger.trim(),
      description: `Voice shortcut: "${routineTrigger.trim()}"`,
      steps: [{ action: 'command', command: routineCommand.trim() }],
    });
    if (!res.ok) {
      setStatusNotice(res.error || 'Failed to create routine.');
      return;
    }
    setRoutineName('');
    setRoutineTrigger('');
    setRoutineCommand('');
    setStatusNotice('Routine created.');
  };

  const templatesToShow =
    routineTemplates.length > 0
      ? routineTemplates
      : DEFAULT_ROUTINE_SLUGS.map((t) => ({
          id: t.slug,
          slug: t.slug,
          name: t.name,
          trigger_phrase: t.trigger,
          enabled: true,
          steps: [],
          is_template: true,
        }));

  return (
    <div className="space-y-5">
      {/* Mode Banner + Tab Switcher */}
      <div className="glass-panel flex flex-col justify-between gap-3 rounded-2xl p-4 sm:flex-row sm:items-center">
        <div className="flex items-start gap-2.5">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0"
            style={{ color: theme.secondaryHex }}
          />
          <div className="text-xs leading-relaxed text-slate-300">
            <span className="font-semibold text-white">
              {isCloud ? 'Live Cloud Memory & Routines.' : 'Guest Mode (Offline Storage).'}
            </span>{' '}
            {isCloud
              ? 'Synced securely across your devices. Sensitive secrets and passwords are never stored.'
              : 'Sign in to sync memories and routines across devices.'}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab('memories')}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'memories'
                ? 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/40'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            Memories
          </button>
          <button
            type="button"
            onClick={() => setTab('routines')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              tab === 'routines'
                ? 'bg-cyan-500/20 text-cyan-100 ring-1 ring-cyan-400/40'
                : 'bg-white/5 text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>Routines</span>
          </button>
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
            Memory: {memoryEnabled ? 'On' : 'Paused'}
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2 text-xs text-cyan-100">
          {statusNotice}
        </div>
      )}

      {tab === 'routines' ? (
        <div className="space-y-4">
          {!isCloud && (
            <div className="glass-panel rounded-2xl p-4 text-xs text-amber-200">
              Sign in to execute, customize, and sync cloud routines across devices.
            </div>
          )}

          {/* Default Templates */}
          <div className="glass-panel space-y-3 rounded-2xl p-4">
            <h2 className="text-sm font-medium text-white">Default Companion Routines</h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {templatesToShow.map((tpl) => {
                const keyId = tpl.slug || tpl.id;
                const isPreview = previewRoutineId === keyId;
                return (
                  <div
                    key={keyId}
                    className="rounded-xl border border-white/10 bg-black/25 p-3 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{tpl.name}</span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-slate-300">
                        {tpl.trigger_phrase || tpl.name}
                      </span>
                    </div>
                    {isPreview && tpl.steps.length > 0 && (
                      <pre className="mt-2 max-h-24 overflow-auto rounded-lg bg-black/40 p-2 font-mono-tech text-[10px] text-slate-300">
                        {JSON.stringify(tpl.steps, null, 2)}
                      </pre>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={!isCloud}
                        onClick={() => void executeBackendRoutine(keyId)}
                        className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-40"
                      >
                        <Play className="h-3 w-3" />
                        <span>Execute</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPreviewRoutineId(isPreview ? null : keyId)
                        }
                        className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] text-slate-200 hover:bg-white/15"
                      >
                        {isPreview ? 'Hide Preview' : 'Preview'}
                      </button>
                      {isCloud && (
                        <button
                          type="button"
                          onClick={() => void cancelBackendRoutine(keyId)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-500/25"
                        >
                          <Square className="h-2.5 w-2.5" />
                          <span>Cancel</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Create Custom Voice Shortcut / Routine */}
          {isCloud && (
            <form
              onSubmit={(e) => void handleCreateRoutine(e)}
              className="glass-panel space-y-3 rounded-2xl p-4"
            >
              <h2 className="text-sm font-medium text-white">
                Create Custom Voice Shortcut
              </h2>
              <div className="grid gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={routineName}
                  onChange={(e) => setRoutineName(e.target.value)}
                  placeholder="Routine name (e.g., Morning Briefing)"
                  className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <input
                  type="text"
                  value={routineTrigger}
                  onChange={(e) => setRoutineTrigger(e.target.value)}
                  placeholder='Voice trigger (e.g., "Morning check")'
                  className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={routineCommand}
                  onChange={(e) => setRoutineCommand(e.target.value)}
                  placeholder="Action command (e.g., Summarize my unread emails and calendar today)"
                  className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold text-white"
                  style={{
                    background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Create</span>
                </button>
              </div>
            </form>
          )}

          {/* Custom Routines List */}
          {isCloud && backendRoutines.length > 0 && (
            <div className="space-y-2">
              {backendRoutines.map((r) => (
                <div
                  key={r.id}
                  className="glass-panel flex items-center justify-between gap-3 rounded-2xl p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-white">{r.name}</div>
                    <div className="text-slate-400">
                      Trigger: {r.trigger_phrase || 'Manual'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void executeBackendRoutine(r.id)}
                      className="rounded-lg bg-cyan-500/20 px-2.5 py-1 font-medium text-cyan-100"
                    >
                      Run
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleBackendRoutine(r.id, !r.enabled)}
                      className="rounded-lg bg-white/10 px-2.5 py-1 text-slate-200"
                    >
                      {r.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteBackendRoutine(r.id)}
                      aria-label="Delete routine"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Add New Memory */}
          <form onSubmit={(e) => void handleAdd(e)} className="glass-panel space-y-3 rounded-2xl p-4">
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
              placeholder="Memory title / key (e.g., Data Structures Exam)"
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
                placeholder={isCloud ? 'Search cloud memories...' : 'Search local memories...'}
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
                  disabled={activeItems.length === 0}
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
                      if (isCloud) {
                        void clearBackendMemories();
                      } else {
                        clearAllMemories();
                      }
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
            {activeItems.length === 0 ? (
              <div className="glass-panel rounded-2xl p-5 text-center text-xs text-slate-400">
                No memories match your filter. Add a memory above to save it.
              </div>
            ) : (
              activeItems.map((mem) => (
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
                          onClick={() => void saveEdit(mem.id, mem.category)}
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
                        {!isCloud && (
                          <button
                            type="button"
                            onClick={() => updateMemory(mem.id, { enabled: !mem.enabled })}
                            className="rounded-lg px-2 py-1 text-[11px] text-slate-300 hover:bg-white/10"
                          >
                            {mem.enabled ? 'On' : 'Off'}
                          </button>
                        )}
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
                          onClick={() => {
                            if (isCloud) {
                              void deleteBackendMemory(mem.id);
                            } else {
                              deleteMemory(mem.id);
                            }
                          }}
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
        </>
      )}
    </div>
  );
};
