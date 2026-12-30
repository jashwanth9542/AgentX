import React, { useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUp,
  Camera,
  Keyboard,
  LogOut,
  Mic,
  MicOff,
  MonitorUp,
  Palette,
  Radio,
  Square,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAgentX } from '../../state/AgentXContext';

export const LiveControlDock: React.FC = () => {
  const {
    theme,
    personalityMode,
    setPersonalityMode,
    exitLiveMode,
    commandInput,
    setCommandInput,
    submitDemoCommand,
    voice,
    media,
  } = useAgentX();

  const [showTextInput, setShowTextInput] = useState(false);
  const [showModes, setShowModes] = useState(false);

  const handleTextSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    submitDemoCommand();
  };

  return (
    <div className="relative z-30 flex w-full max-w-2xl flex-col items-center gap-2.5 px-3">
      {/* Optional Text Input Fallback Popover */}
      <AnimatePresence>
        {showTextInput && (
          <motion.form
            onSubmit={handleTextSubmit}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="glass-panel flex w-full max-w-lg items-center gap-2 rounded-2xl p-2"
          >
            <input
              type="text"
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
              placeholder="Type a message in Demo Mode..."
              autoFocus
              className="w-full bg-transparent px-2.5 py-1.5 text-sm text-white placeholder-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!commandInput.trim()}
              aria-label="Send message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white disabled:opacity-35"
              style={{
                background: `linear-gradient(135deg, ${theme.accentHex}, ${theme.secondaryHex})`,
              }}
            >
              <ArrowUp className="h-4 w-4" />
            </button>
          </motion.form>
        )}
      </AnimatePresence>

      {/* Personality Selector Popover */}
      <AnimatePresence>
        {showModes && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="glass-panel flex flex-wrap items-center justify-center gap-1.5 rounded-2xl p-2"
          >
            {PERSONALITY_MODE_ORDER.map((modeId) => {
              const m = PERSONALITY_THEMES[modeId];
              const active = modeId === personalityMode;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => {
                    setPersonalityMode(modeId);
                    setShowModes(false);
                  }}
                  className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-all ${
                    active
                      ? 'bg-white/15 text-white'
                      : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: m.accentHex }}
                  />
                  <span>{m.name}</span>
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Control Dock */}
      <div className="glass-panel flex flex-wrap items-center justify-center gap-1.5 rounded-full px-3 py-2 sm:gap-2 sm:px-4">
        {/* Microphone */}
        <button
          type="button"
          onClick={voice.toggleListening}
          aria-label={voice.isListening ? 'Stop microphone' : 'Start microphone'}
          title={
            voice.speechRecognitionSupported
              ? voice.isListening
                ? 'Stop Microphone'
                : 'Start Microphone'
              : 'Microphone (Use Text Fallback)'
          }
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-all ${
            voice.isListening
              ? 'bg-cyan-500/25 text-cyan-200 ring-2 ring-cyan-400/60'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          {voice.isListening ? (
            <Mic className="h-4 w-4 animate-pulse" />
          ) : (
            <MicOff className="h-4 w-4" />
          )}
        </button>

        {/* Mute / Unmute */}
        <button
          type="button"
          onClick={voice.toggleMute}
          aria-label={voice.isMuted ? 'Unmute companion' : 'Mute companion'}
          title={voice.isMuted ? 'Unmute Audio' : 'Mute Audio'}
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            voice.isMuted
              ? 'bg-amber-500/20 text-amber-200'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          {voice.isMuted ? (
            <VolumeX className="h-4 w-4" />
          ) : (
            <Volume2 className="h-4 w-4" />
          )}
        </button>

        {/* Stop Speaking */}
        {voice.isSpeaking && (
          <button
            type="button"
            onClick={voice.stopSpeaking}
            aria-label="Stop speaking"
            title="Stop Speaking"
            className="flex h-10 items-center gap-1.5 rounded-full bg-rose-500/20 px-3 text-xs font-medium text-rose-200 transition-colors hover:bg-rose-500/30"
          >
            <Square className="h-3.5 w-3.5 fill-current" />
            <span className="hidden sm:inline">Stop</span>
          </button>
        )}

        {/* Camera */}
        <button
          type="button"
          onClick={() => void media.toggleCamera()}
          aria-label={media.isCameraOn ? 'Turn off camera' : 'Turn on camera'}
          title={media.isCameraOn ? 'Turn Off Camera' : 'Turn On Camera'}
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            media.isCameraOn
              ? 'bg-cyan-500/25 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Camera className="h-4 w-4" />
        </button>

        {/* Screen Sharing */}
        <button
          type="button"
          onClick={() => void media.toggleScreenShare()}
          aria-label={media.isScreenSharing ? 'Stop screen share' : 'Share screen'}
          title={media.isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            media.isScreenSharing
              ? 'bg-violet-500/25 text-violet-200 ring-1 ring-violet-400/50'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <MonitorUp className="h-4 w-4" />
        </button>

        {/* Text Input Toggle */}
        <button
          type="button"
          onClick={() => setShowTextInput((prev) => !prev)}
          aria-label="Toggle text input"
          title="Text Input"
          className={`flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            showTextInput
              ? 'bg-white/15 text-white'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Keyboard className="h-4 w-4" />
        </button>

        {/* Personality Selector */}
        <button
          type="button"
          onClick={() => setShowModes((prev) => !prev)}
          aria-label="Select personality mode"
          title="Switch Personality"
          className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
            showModes
              ? 'bg-white/15 text-white'
              : 'text-slate-300 hover:bg-white/10 hover:text-white'
          }`}
        >
          <Palette className="h-4 w-4" style={{ color: theme.accentHex }} />
          <span className="hidden sm:inline">{theme.shortLabel}</span>
        </button>

        {/* Optional Hands-Free Mode (Explicit user activation) */}
        <button
          type="button"
          onClick={voice.toggleHandsFree}
          aria-label="Toggle hands-free conversation mode"
          title="Optional Hands-Free Mode (Explicit Activation)"
          className={`flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors ${
            voice.handsFreeMode
              ? 'bg-cyan-500/20 text-cyan-200 ring-1 ring-cyan-400/50'
              : 'text-slate-400 hover:bg-white/10 hover:text-slate-200'
          }`}
        >
          <Radio className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Hands-Free</span>
        </button>

        <div className="mx-0.5 h-5 w-px bg-white/10" />

        {/* Exit Live Mode */}
        <button
          type="button"
          onClick={exitLiveMode}
          aria-label="Exit AgentX Live Mode"
          className="flex h-10 items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:bg-white/15 hover:text-white"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Exit Live</span>
        </button>
      </div>
    </div>
  );
};
