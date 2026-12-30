import React, { useMemo, useState } from 'react';
import { MessageSquareQuote, X } from 'lucide-react';
import {
  FAMILY_PROFILE_LIST,
  userTypeToFamilyProfile,
} from '../../config/familyProfiles';
import { useAgentX } from '../../state/AgentXContext';

export const TrySayingBar: React.FC = () => {
  const { studentProfile, submitDemoCommand, easyModeSettings } = useAgentX();
  const [hidden, setHidden] = useState(false);

  const profileId = userTypeToFamilyProfile(studentProfile.userType);
  const suggestions = useMemo(() => {
    const found =
      FAMILY_PROFILE_LIST.find((p) => p.id === profileId) ??
      FAMILY_PROFILE_LIST[FAMILY_PROFILE_LIST.length - 1];
    return found.trySaying;
  }, [profileId]);

  if (hidden) {
    return (
      <button
        type="button"
        onClick={() => setHidden(false)}
        className="text-[11px] text-slate-400 hover:text-slate-200 transition"
      >
        Show &ldquo;Try saying&rdquo; suggestions
      </button>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-center gap-1.5 px-2">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
        <MessageSquareQuote className="h-3 w-3 text-cyan-300" />
        Try saying:
      </span>
      {suggestions.map((phrase) => (
        <button
          key={phrase}
          type="button"
          onClick={() => submitDemoCommand(phrase)}
          className={`rounded-full border border-white/10 bg-white/[0.04] text-slate-200 transition hover:border-cyan-400/40 hover:bg-cyan-500/15 hover:text-white ${
            easyModeSettings.enabled || profileId === 'senior'
              ? 'min-h-[48px] px-4 py-2 text-sm'
              : 'px-2.5 py-1 text-[11px]'
          }`}
        >
          &ldquo;{phrase}&rdquo;
        </button>
      ))}
      <button
        type="button"
        onClick={() => setHidden(true)}
        aria-label="Hide Try saying suggestions"
        title="Hide suggestions"
        className="rounded-full p-1 text-slate-500 hover:bg-white/10 hover:text-slate-300"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
};
