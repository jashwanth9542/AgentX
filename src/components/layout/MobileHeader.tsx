import React from 'react';
import { Activity, Menu, Sparkles } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

export const MobileHeader: React.FC = () => {
  const { theme, setMobileNavOpen, setMobileActivityOpen } = useAgentX();

  return (
    <header className="glass-panel relative z-30 flex items-center justify-between rounded-2xl px-3.5 py-2.5 lg:hidden">
      <button
        type="button"
        onClick={() => setMobileNavOpen(true)}
        aria-label="Open navigation menu"
        className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white"
      >
        <Menu className="h-5 w-5" />
      </button>

      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4" style={{ color: theme.accentHex }} />
        <span className="font-display text-sm font-bold text-white">AgentX</span>
        <span className="font-mono-tech rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 text-[9px] text-slate-300 uppercase">
          Demo
        </span>
      </div>

      <button
        type="button"
        onClick={() => setMobileActivityOpen(true)}
        aria-label="Open activity panel"
        className="rounded-xl p-2 text-slate-300 hover:bg-white/10 hover:text-white xl:hidden"
      >
        <Activity className="h-5 w-5" style={{ color: theme.secondaryHex }} />
      </button>
    </header>
  );
};
