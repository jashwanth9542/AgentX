import React, { useState } from 'react';
import { Check, Copy, Download, FileEdit } from 'lucide-react';
import { downloadTextFile } from '../../services/autopilotService';
import { useAgentX } from '../../state/AgentXContext';
import type { NotesSectionType } from '../../types/autopilot';

const NOTE_SECTIONS: { id: NotesSectionType; label: string; sample: string }[] = [
  {
    id: 'revision_notes',
    label: 'Revision Notes',
    sample: `# Revision Notes (Demo Material)\n\n- Lists are mutable; tuples are immutable.\n- Dictionary keys must be hashable.\n- Use enumerate() instead of manual index counters.`,
  },
  {
    id: 'topic_summaries',
    label: 'Topic Summaries',
    sample: `# Topic Summary: Python Functions & Scope (Demo Material)\n\nLEGB Rule: Local -> Enclosing -> Global -> Built-in.\nDecorators wrap functions to extend behavior without modifying source code.`,
  },
  {
    id: 'definitions',
    label: 'Definitions',
    sample: `# Key Definitions (Demo Material)\n\n- Generator: A function using yield that produces items lazily.\n- Closure: A nested function remembering variables from its enclosing scope.`,
  },
  {
    id: 'formulas',
    label: 'Key Formulas',
    sample: `# Complexity Quick Reference (Demo Material)\n\n- Dict Lookup: O(1) average\n- List Sort (Timsort): O(n log n)\n- Binary Search: O(log n)`,
  },
  {
    id: 'flashcards',
    label: 'Flashcards',
    sample: `# Flashcards (Demo Material)\n\nQ: What does list.copy() create?\nA: A shallow copy of the list.\n\nQ: What is the difference between == and is?\nA: == compares values; is compares object identity.`,
  },
  {
    id: 'practice_questions',
    label: 'Practice Questions',
    sample: `# Practice Questions (Demo Material)\n\n1. Trace: [i**2 for i in range(5) if i % 2 == 1]\n2. Explain why def f(a=[]): is risky in Python.`,
  },
];

export const NotesStudioPanel: React.FC = () => {
  const { theme } = useAgentX();
  const [activeType, setActiveType] = useState<NotesSectionType>('revision_notes');
  const [contents, setContents] = useState<Record<NotesSectionType, string>>(() =>
    NOTE_SECTIONS.reduce(
      (acc, item) => ({ ...acc, [item.id]: item.sample }),
      {} as Record<NotesSectionType, string>
    )
  );
  const [copied, setCopied] = useState(false);

  const currentText = contents[activeType];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors
    }
  };

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileEdit className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-base font-semibold text-white">
            Smart Notes Studio
          </h2>
        </div>
        <span className="font-mono-tech rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-slate-300 uppercase">
          Editable Demo Material
        </span>
      </div>

      {/* Section Tabs */}
      <div className="flex flex-wrap gap-1.5">
        {NOTE_SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => setActiveType(sec.id)}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${
              activeType === sec.id
                ? 'bg-white/15 font-medium text-white'
                : 'bg-white/[0.04] text-slate-400 hover:text-slate-200'
            }`}
          >
            {sec.label}
          </button>
        ))}
      </div>

      {/* Editable Document Area */}
      <textarea
        rows={10}
        value={currentText}
        onChange={(e) =>
          setContents((prev) => ({ ...prev, [activeType]: e.target.value }))
        }
        className="font-mono-tech w-full rounded-xl border border-white/10 bg-black/40 p-3.5 text-xs leading-relaxed text-slate-100 focus:border-white/25 focus:outline-none"
      />

      {/* Actions */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-300" /> : <Copy className="h-3.5 w-3.5" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>

        <button
          type="button"
          onClick={() =>
            downloadTextFile(`agentx-${activeType}.txt`, currentText, 'text/plain')
          }
          className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white"
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download .txt</span>
        </button>

        <button
          type="button"
          onClick={() =>
            downloadTextFile(`agentx-${activeType}.md`, currentText, 'text/markdown')
          }
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
          style={{
            background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
          }}
        >
          <Download className="h-3.5 w-3.5" />
          <span>Download .md</span>
        </button>
      </div>
    </div>
  );
};
