import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUp, Camera, Mic, MonitorUp, Paperclip, Square } from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';
import type { SpeechLocale } from '../../types/commands';

export const CommandInputBar: React.FC = () => {
  const {
    commandInput,
    setCommandInput,
    submitDemoCommand,
    speechLocale,
    setSpeechLocale,
    handsFreeStatus,
    pausePythonHandsFree,
    theme,
    voice,
    media,
    emergencyStop,
  } = useAgentX();

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitDemoCommand();
  };

  const triggerAttachmentDemo = () => {
    submitDemoCommand('Help me analyze my uploaded document or notes.');
  };

  return (
    <form onSubmit={handleSubmit} className="w-full max-w-2xl">
      {(voice.voiceError || media.mediaError) && (
        <p className="mb-1.5 text-center text-[11px] text-amber-300/90">
          {voice.voiceError ?? media.mediaError}
        </p>
      )}

      <div
        className="glass-panel relative flex items-center gap-2 rounded-full p-2 pl-2.5 transition-all duration-300"
        style={{
          borderColor: voice.isListening
            ? `rgba(${theme.secondaryRgb}, 0.5)`
            : 'rgba(255,255,255,0.09)',
          boxShadow: voice.isListening
            ? `0 0 32px -8px rgba(${theme.secondaryRgb}, 0.45), 0 20px 50px rgba(0,0,0,0.45)`
            : undefined,
        }}
      >
        {/* Prominent Voice Button */}
        <motion.button
          type="button"
          onClick={() => {
            if (
              !window.agentxDesktop?.isElectron &&
              !voice.isListening &&
              handsFreeStatus.isListening
            ) {
              void pausePythonHandsFree();
            }
            voice.toggleListening();
          }}
          whileTap={{ scale: 0.94 }}
          aria-label={voice.isListening ? 'Stop listening' : 'Talk to AgentX'}
          title="Speak with AgentX"
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-all ${
            voice.isListening
              ? 'bg-cyan-500/25 text-cyan-200 ring-2 ring-cyan-400/50'
              : 'bg-white/[0.07] text-slate-200 hover:bg-white/[0.13] hover:text-white'
          }`}
        >
          <Mic className={`h-4 w-4 ${voice.isListening ? 'animate-pulse' : ''}`} />
        </motion.button>

        {/* Conversational Input */}
        <input
          type="text"
          value={voice.interimTranscript || commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder={
            voice.isListening
              ? 'Listening... speak naturally'
              : 'Ask anything, or tap the mic to talk...'
          }
          className="min-w-0 flex-1 bg-transparent px-1.5 py-2 text-sm text-slate-100 placeholder-slate-400/80 focus:outline-none"
        />

        {/* Subtle Multimodal Controls + Voice Language */}
        <div className="flex items-center gap-0.5">
          <select
            value={speechLocale}
            onChange={(e) => setSpeechLocale(e.target.value as SpeechLocale)}
            aria-label="Voice language"
            title="Speech recognition language"
            className="hidden rounded-full bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-slate-300 focus:outline-none sm:inline-block"
          >
            <option value="en-IN" className="bg-slate-900">EN</option>
            <option value="te-IN" className="bg-slate-900">TE</option>
            <option value="hi-IN" className="bg-slate-900">HI</option>
          </select>

          {(voice.isSpeaking || voice.isListening) && (
            <button
              type="button"
              onClick={() => void emergencyStop()}
              title="Emergency Stop (stop voice & cancel active tasks)"
              aria-label="Emergency Stop"
              className="rounded-full bg-rose-500/25 p-2 text-rose-200 ring-1 ring-rose-400/40 hover:bg-rose-500/40"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
            </button>
          )}

          <div className="hidden items-center gap-0.5 sm:flex">
          <button
            type="button"
            onClick={() => void media.toggleCamera()}
            title="Camera"
            aria-label="Toggle camera"
            className={`rounded-full p-2 transition-colors ${
              media.isCameraOn
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
            }`}
          >
            <Camera className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => void media.toggleScreenShare()}
            title="Share screen"
            aria-label="Toggle screen sharing"
            className={`rounded-full p-2 transition-colors ${
              media.isScreenSharing
                ? 'bg-violet-500/20 text-violet-200'
                : 'text-slate-400 hover:bg-white/[0.06] hover:text-slate-200'
            }`}
          >
            <MonitorUp className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={triggerAttachmentDemo}
            title="Attach file (Demo)"
            aria-label="Attach file"
            className="rounded-full p-2 text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-slate-200"
          >
            <Paperclip className="h-4 w-4" />
          </button>
          </div>
        </div>

        {/* Send Button */}
        <motion.button
          type="submit"
          whileHover={{ scale: 1.04 }}
          whileTap={{ scale: 0.95 }}
          aria-label="Send message"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white transition-all"
          style={{
            background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
            opacity: commandInput.trim() ? 1 : 0.72,
          }}
        >
          <ArrowUp className="h-4 w-4" />
        </motion.button>
      </div>
    </form>
  );
};
