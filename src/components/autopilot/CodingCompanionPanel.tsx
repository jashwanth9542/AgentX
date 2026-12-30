import React, { useState } from 'react';
import { Code2, ImagePlus, Sparkles } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { CodingHelpRequest } from '../../types/autopilot';

export const CodingCompanionPanel: React.FC = () => {
  const { theme, triggerDemoState } = useAgentX();

  const [language, setLanguage] = useState('Python');
  const [code, setCode] = useState(
    `def add_item(item, bucket=[]):\n    bucket.append(item)\n    return bucket`
  );
  const [errorDescription, setErrorDescription] = useState(
    'Calling add_item(1) then add_item(2) unexpectedly returns [1, 2].'
  );
  const [screenshotName, setScreenshotName] = useState('');
  const [preparedPayload, setPreparedPayload] = useState<CodingHelpRequest | null>(
    null
  );

  const handleScreenshot = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setScreenshotName(file.name);
    }
  };

  const handleRequest = (requestType: 'explain' | 'debug') => {
    const payload: CodingHelpRequest = {
      language,
      code,
      errorDescription,
      screenshotAttached: Boolean(screenshotName),
      requestType,
    };
    setPreparedPayload(payload);
    triggerDemoState('thinking');
  };

  return (
    <div className="glass-panel space-y-4 rounded-2xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Code2 className="h-4 w-4" style={{ color: theme.secondaryHex }} />
          <h2 className="font-display text-base font-semibold text-white">
            Coding Companion
          </h2>
        </div>

        <select
          value={language}
          onChange={(e) => setLanguage(e.target.value)}
          aria-label="Programming language"
          className="rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-xs text-white focus:outline-none"
        >
          <option value="Python">Python</option>
          <option value="TypeScript">TypeScript</option>
          <option value="JavaScript">JavaScript</option>
          <option value="C++">C++</option>
          <option value="Java">Java</option>
        </select>
      </div>

      <label className="block space-y-1 text-xs">
        <span className="text-slate-400">Paste Code</span>
        <textarea
          rows={6}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="font-mono-tech w-full rounded-xl border border-white/10 bg-black/45 p-3 text-xs text-slate-100 focus:border-white/25 focus:outline-none"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="text-slate-400">Describe Error or Question</span>
        <input
          type="text"
          value={errorDescription}
          onChange={(e) => setErrorDescription(e.target.value)}
          className="w-full rounded-xl border border-white/10 bg-black/35 px-3 py-2 text-xs text-white focus:border-white/25 focus:outline-none"
        />
      </label>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="glass-pill inline-flex cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-xs text-slate-200 hover:text-white">
          <ImagePlus className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
          <span>
            {screenshotName ? `Screenshot: ${screenshotName}` : 'Attach Screenshot'}
          </span>
          <input
            type="file"
            accept="image/*"
            onChange={handleScreenshot}
            className="hidden"
          />
        </label>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleRequest('explain')}
            className="glass-pill rounded-xl px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white"
          >
            Request Explanation
          </button>
          <button
            type="button"
            onClick={() => handleRequest('debug')}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white"
            style={{
              background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            }}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Prepare Debug Request</span>
          </button>
        </div>
      </div>

      {preparedPayload && (
        <div className="rounded-xl border border-cyan-400/25 bg-black/40 p-3.5 text-xs">
          <p className="font-semibold text-cyan-200">
            Request Queued for Future Gemini Integration (Not Executed)
          </p>
          <p className="mt-1 text-slate-300">
            Type: <span className="uppercase">{preparedPayload.requestType}</span> ·
            Language: {preparedPayload.language} · Screenshot:{' '}
            {preparedPayload.screenshotAttached ? 'Yes' : 'No'}
          </p>
        </div>
      )}
    </div>
  );
};
