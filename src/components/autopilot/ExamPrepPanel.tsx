import React, { useState } from 'react';
import { FileUp, Rocket, Sparkles } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { PreferredLanguage } from '../../types/agentx';
import type { ExamPrepRequest } from '../../types/autopilot';

const EXAM_MISSION_STAGES = [
  'Analyze syllabus',
  'Identify important topics',
  'Create study schedule',
  'Generate revision notes',
  'Generate practice quiz',
  'Verify and deliver study pack',
];

export const ExamPrepPanel: React.FC = () => {
  const { theme, studentProfile, launchMissionInWorkspace } = useAgentX();

  const [subject, setSubject] = useState('Python Programming');
  const [examDate, setExamDate] = useState('2026-12-31');
  const [availableMinutes, setAvailableMinutes] = useState(120);
  const [syllabusText, setSyllabusText] = useState(
    'Lists, Tuples, Dictionaries, List Comprehensions, Functions, *args/**kwargs, OOP, Generators, Exceptions'
  );
  const [prepLevel, setPrepLevel] = useState<ExamPrepRequest['prepLevel']>('intermediate');
  const [preferredLanguage, setPreferredLanguage] = useState<PreferredLanguage>(
    studentProfile.preferredLanguage
  );
  const [fileName, setFileName] = useState<string>('');
  const [fileError, setFileError] = useState<string | null>(null);

  const handleFileAttach = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFileError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size === 0) {
      setFileError('Selected file is empty. Please choose a valid syllabus file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setFileError('File exceeds 2 MB limit. Please attach a smaller text file.');
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.trim()) {
        setSyllabusText(reader.result.slice(0, 2000));
      } else {
        setFileError('Unable to read text from this file.');
      }
    };
    reader.readAsText(file);
  };

  const handleLaunchExamMission = (e: React.FormEvent) => {
    e.preventDefault();
    const request: ExamPrepRequest = {
      subject: subject.trim() || 'Python',
      examDate,
      availableMinutes,
      syllabusText,
      syllabusFileName: fileName || undefined,
      prepLevel,
      preferredLanguage,
    };

    const objective = `Prepare a complete ${request.availableMinutes}-minute ${request.subject} exam study plan (${request.prepLevel} level).`;
    launchMissionInWorkspace(objective);
  };

  return (
    <form onSubmit={handleLaunchExamMission} className="space-y-5">
      <div className="glass-panel space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4" style={{ color: theme.accentHex }} />
            <h2 className="font-display text-base font-semibold text-white">
              Prepare My Exam — One-Command Mission
            </h2>
          </div>
          <span className="font-mono-tech rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[10px] text-slate-300 uppercase">
            Routes to Mission Control · Demo
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs">
            <span className="text-slate-400">Subject</span>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white focus:border-white/25 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-slate-400">Exam Date</span>
            <input
              type="date"
              value={examDate}
              onChange={(e) => setExamDate(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white focus:border-white/25 focus:outline-none"
            />
          </label>

          <label className="space-y-1 text-xs">
            <span className="text-slate-400">Available Study Time (minutes)</span>
            <input
              type="number"
              min={30}
              max={600}
              step={15}
              value={availableMinutes}
              onChange={(e) => setAvailableMinutes(Number(e.target.value) || 120)}
              className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white focus:border-white/25 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Prep Level</span>
              <select
                value={prepLevel}
                onChange={(e) =>
                  setPrepLevel(e.target.value as ExamPrepRequest['prepLevel'])
                }
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:outline-none"
              >
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </label>

            <label className="space-y-1 text-xs">
              <span className="text-slate-400">Language</span>
              <select
                value={preferredLanguage}
                onChange={(e) =>
                  setPreferredLanguage(e.target.value as PreferredLanguage)
                }
                className="w-full rounded-xl border border-white/10 bg-slate-900 px-2.5 py-2 text-xs text-white focus:outline-none"
              >
                <option value="en">English</option>
                <option value="te">Telugu</option>
                <option value="hi">Hindi</option>
              </select>
            </label>
          </div>
        </div>

        <label className="block space-y-1 text-xs">
          <span className="text-slate-400">Topics &amp; Syllabus</span>
          <textarea
            rows={3}
            value={syllabusText}
            onChange={(e) => setSyllabusText(e.target.value)}
            placeholder="Paste syllabus topics or attach a local .txt/.md syllabus file..."
            className="w-full rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-xs text-white focus:border-white/25 focus:outline-none"
          />
        </label>

        {/* Local Syllabus File Attachment */}
        {fileError && (
          <p className="text-xs text-amber-300">{fileError}</p>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="glass-pill inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white">
            <FileUp className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
            <span>{fileName ? `Attached: ${fileName}` : 'Attach Syllabus (.txt / .md)'}</span>
            <input
              type="file"
              accept=".txt,.md,.csv"
              onChange={handleFileAttach}
              className="hidden"
            />
          </label>

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-semibold text-white"
            style={{
              background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          >
            <Rocket className="h-4 w-4" />
            <span>Prepare My Exam</span>
          </button>
        </div>
      </div>

      {/* Mission Pipeline Preview */}
      <div className="glass-panel space-y-2.5 rounded-2xl p-4">
        <p className="text-xs font-medium text-slate-300">
          Structured Mission Pipeline (Simulated in Mission Control):
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {EXAM_MISSION_STAGES.map((stage, i) => (
            <div
              key={stage}
              className="rounded-xl border border-white/[0.06] bg-black/30 px-3 py-2 text-xs text-slate-300"
            >
              <span className="font-mono-tech mr-1.5 text-[10px] text-slate-500">
                0{i + 1}
              </span>
              {stage}
            </div>
          ))}
        </div>
      </div>
    </form>
  );
};
