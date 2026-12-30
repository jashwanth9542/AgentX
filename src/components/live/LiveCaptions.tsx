import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

export const LiveCaptions: React.FC = () => {
  const { theme, companionMood, conversationMessages, voice, media } = useAgentX();
  const [historyOpen, setHistoryOpen] = useState(false);

  const latestMessage = conversationMessages[conversationMessages.length - 1];
  const recentHistory = conversationMessages.slice(-6);

  const statusBadge = voice.isListening
    ? 'Listening · Browser Mic'
    : voice.isSpeaking
    ? 'Speaking · Local Demo'
    : companionMood === 'executing'
    ? 'Executing · Simulated Demo'
    : companionMood === 'thinking'
    ? 'Thinking · Simulated Demo'
    : companionMood === 'error'
    ? 'Notice · Check Input'
    : companionMood === 'sleeping'
    ? 'Sleeping · Move to Wake'
    : 'Standby · Local Demo Mode';

  return (
    <div className="relative z-20 flex w-full max-w-2xl flex-col items-center gap-2.5 px-4 text-center">
      {/* Live Status & Expand History Toggle */}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="glass-pill inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium text-slate-200">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: voice.isListening
                ? '#22d3ee'
                : companionMood === 'error'
                ? '#fbbf24'
                : theme.secondaryHex,
              boxShadow: `0 0 8px ${theme.secondaryHex}`,
            }}
          />
          <span>{statusBadge}</span>
        </span>

        {voice.handsFreeMode && (
          <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[10px] font-medium text-cyan-200">
            Hands-Free Armed
          </span>
        )}

        <button
          type="button"
          onClick={() => setHistoryOpen((prev) => !prev)}
          className="glass-pill inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] text-slate-300 transition-colors hover:text-white"
        >
          <MessageSquare className="h-3 w-3" />
          <span>History ({conversationMessages.length})</span>
          {historyOpen ? (
            <ChevronDown className="h-3 w-3" />
          ) : (
            <ChevronUp className="h-3 w-3" />
          )}
        </button>
      </div>

      {/* Live Speech Interim Transcript OR Latest Caption */}
      <AnimatePresence mode="wait">
        {voice.interimTranscript ? (
          <motion.p
            key="interim"
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="max-w-xl text-sm font-medium text-cyan-200 sm:text-base"
          >
            “{voice.interimTranscript}”
          </motion.p>
        ) : latestMessage ? (
          <motion.div
            key={latestMessage.id}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.25 }}
            className="max-w-xl space-y-1"
          >
            <p className="text-sm leading-relaxed text-slate-100 sm:text-base">
              {latestMessage.text}
            </p>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Voice or Media Error Notice */}
      {(voice.voiceError || media.mediaError) && (
        <p className="text-xs text-amber-300/90">
          {voice.voiceError ?? media.mediaError}
        </p>
      )}

      {/* Expandable Conversation History Drawer */}
      <AnimatePresence>
        {historyOpen && (
          <motion.div
            initial={{ opacity: 0, y: 10, height: 0 }}
            animate={{ opacity: 1, y: 0, height: 'auto' }}
            exit={{ opacity: 0, y: 8, height: 0 }}
            className="glass-panel w-full overflow-hidden rounded-2xl text-left"
          >
            <div className="max-h-48 space-y-2.5 overflow-y-auto p-3.5">
              {recentHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-0.5 rounded-xl px-3 py-2 text-xs ${
                    msg.role === 'user'
                      ? 'ml-6 bg-white/[0.06] text-slate-100'
                      : 'mr-6 border border-white/[0.07] bg-black/30 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] text-slate-400">
                    <span className="font-medium uppercase">
                      {msg.role === 'user' ? 'You' : `${msg.mode} · Demo`}
                    </span>
                    <span className="font-mono-tech">{msg.timestamp}</span>
                  </div>
                  <p className="leading-relaxed">{msg.text}</p>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
