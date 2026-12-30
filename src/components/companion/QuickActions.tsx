import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  CalendarCheck,
  ChevronDown,
  Eye,
  HeartHandshake,
  Lightbulb,
  Mic,
  MoreHorizontal,
  Music,
  Pill,
  Search,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { UserType } from '../../types/agentx';

interface QuickActionDef {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

export const QuickActions: React.FC = () => {
  const {
    submitDemoCommand,
    companionMood,
    theme,
    studentProfile,
    setActiveNav,
    openDailyAssistant,
    openScamGuard,
    openVisionWorkspace,
    openMediLens,
    mediaPlayer,
    voice,
  } = useAgentX();

  const isThinking = companionMood === 'thinking';
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [moreOpen]);

  const { primaryActions, secondaryActions } = useMemo(() => {
    const actionsMap: Record<string, QuickActionDef> = {
      study: {
        id: 'study',
        label: 'Study Planner',
        icon: BookOpen,
        run: () => setActiveNav('student-autopilot'),
      },
      vision: {
        id: 'vision',
        label: 'AgentX Vision',
        icon: Eye,
        run: () => openVisionWorkspace(null),
      },
      daily: {
        id: 'daily',
        label: 'Daily Assistant',
        icon: CalendarCheck,
        run: () => openDailyAssistant(),
      },
      medilens: {
        id: 'medilens',
        label: 'MediLens',
        icon: Pill,
        run: () => openMediLens('overview'),
      },
      scam: {
        id: 'scam',
        label: 'Scam Guard',
        icon: ShieldAlert,
        run: () => openScamGuard(),
      },
      voice: {
        id: 'voice',
        label: 'Voice Assistant',
        icon: Mic,
        run: () => voice.toggleListening(),
      },
      tasks: {
        id: 'tasks',
        label: 'Task Management',
        icon: Sparkles,
        run: () => setActiveNav('agent-workspace'),
      },
      research: {
        id: 'research',
        label: 'Research',
        icon: Search,
        run: () => submitDemoCommand('Help me research a topic.'),
      },
      understand: {
        id: 'understand',
        label: 'Help me understand',
        icon: Lightbulb,
        run: () => submitDemoCommand('Help me understand a tricky concept simply.'),
      },
      talk: {
        id: 'talk',
        label: 'Just talk',
        icon: HeartHandshake,
        run: () => submitDemoCommand('Hey! Let us just chat for a minute.'),
      },
      media: {
        id: 'media',
        label: 'Media Center',
        icon: Music,
        run: () => {
          mediaPlayer.setIsOpen(true);
          mediaPlayer.setIsMinimized(false);
        },
      },
    };

    const userType: UserType | undefined = studentProfile.userType;
    let primaryKeys: string[];
    if (userType === 'student') {
      primaryKeys = ['study', 'vision', 'daily'];
    } else if (userType === 'senior') {
      primaryKeys = ['medilens', 'scam', 'voice'];
    } else if (userType === 'professional') {
      primaryKeys = ['daily', 'tasks', 'research'];
    } else if (userType === 'parent') {
      primaryKeys = ['daily', 'scam', 'medilens'];
    } else {
      primaryKeys = ['daily', 'vision', 'scam'];
    }

    const primarySet = new Set(primaryKeys);
    const primary = primaryKeys.map((k) => actionsMap[k]);
    const secondary = Object.values(actionsMap).filter((a) => !primarySet.has(a.id));
    return { primaryActions: primary, secondaryActions: secondary };
  }, [
    studentProfile.userType,
    setActiveNav,
    openVisionWorkspace,
    openDailyAssistant,
    openMediLens,
    openScamGuard,
    voice,
    submitDemoCommand,
    mediaPlayer,
  ]);

  return (
    <div className="relative flex flex-wrap items-center justify-center gap-2">
      {primaryActions.map((action) => {
        const Icon = action.icon;
        return (
          <button
            key={action.id}
            type="button"
            onClick={action.run}
            disabled={isThinking}
            className="group flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-slate-100 backdrop-blur-md transition-all hover:-translate-y-0.5 hover:border-white/25 hover:bg-white/[0.12] hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span
              style={{ color: theme.secondaryHex }}
              className="transition-transform group-hover:scale-110"
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <span>{action.label}</span>
          </button>
        );
      })}

      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setMoreOpen((prev) => !prev)}
          aria-expanded={moreOpen}
          className={`flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-medium backdrop-blur-md transition-all ${
            moreOpen
              ? 'border-cyan-400/45 bg-cyan-500/20 text-white'
              : 'border-white/12 bg-white/[0.06] text-slate-200 hover:border-white/25 hover:bg-white/[0.12] hover:text-white'
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
          <span>More</span>
          <ChevronDown
            className={`h-3 w-3 transition-transform ${moreOpen ? 'rotate-180' : ''}`}
          />
        </button>

        {moreOpen && (
          <div className="absolute bottom-full left-1/2 z-30 mb-2 max-h-72 w-52 -translate-x-1/2 overflow-y-auto rounded-2xl border border-white/15 bg-[#0d1326]/95 p-1.5 shadow-2xl backdrop-blur-xl">
            {secondaryActions.map((action) => {
              const Icon = action.icon;
              return (
                <button
                  key={action.id}
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    action.run();
                  }}
                  disabled={isThinking}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-slate-200 transition hover:bg-white/10 hover:text-white disabled:opacity-45"
                >
                  <Icon className="h-3.5 w-3.5 text-cyan-300" />
                  <span>{action.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
