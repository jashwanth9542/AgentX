import React, { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  FastForward,
  Film,
  FolderPlus,
  Maximize2,
  Minimize2,
  Music,
  Pause,
  Play,
  Repeat,
  Rewind,
  Shuffle,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  X,
  Video,
} from 'lucide-react';
import { useAgentX } from '../../state/AgentXContext';

export const MediaCenterWorkspace: React.FC = () => {
  const { mediaPlayer, theme } = useAgentX();
  const [ytInput, setYtInput] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);
  const playerStageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!mediaPlayer.isOpen) return null;

  const isPlaying = mediaPlayer.status === 'playing';

  const handleLoadYouTube = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ytInput.trim()) return;
    void mediaPlayer.loadYouTubeVideo(ytInput);
  };

  const handleFullscreen = () => {
    const el = playerStageRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen?.();
    } else {
      void el.requestFullscreen?.();
    }
  };

  return (
    <>
      {/* Minimized Floating Pill */}
      {mediaPlayer.isMinimized && (
        <div className="pointer-events-auto fixed right-4 bottom-24 z-40 flex items-center gap-2 rounded-full border border-white/15 bg-black/85 px-3 py-1.5 text-xs text-white shadow-2xl backdrop-blur-xl">
          <Music className="h-3.5 w-3.5 text-cyan-300" />
          <span className="max-w-[140px] truncate font-medium">
            {mediaPlayer.source === 'local' && mediaPlayer.activeTrack
              ? mediaPlayer.activeTrack.cleanTitle
              : mediaPlayer.source === 'youtube' && mediaPlayer.youtubeVideoId
              ? `YouTube (${mediaPlayer.youtubeVideoId})`
              : 'Media Center'}
          </span>
          <button
            type="button"
            onClick={() =>
              isPlaying ? mediaPlayer.pause() : void mediaPlayer.resume()
            }
            aria-label={isPlaying ? 'Pause' : 'Play'}
            className="rounded-full bg-white/10 p-1 hover:bg-white/20"
          >
            {isPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
          </button>
          <button
            type="button"
            onClick={() => mediaPlayer.setIsMinimized(false)}
            aria-label="Expand Media Center"
            className="rounded-full bg-white/10 p-1 hover:bg-white/20"
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={mediaPlayer.closeMediaCenter}
            aria-label="Close Media Center"
            className="rounded-full bg-white/10 p-1 text-rose-300 hover:bg-rose-500/30"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Full Floating Media Center Panel (hidden visually when minimized so playback stays alive) */}
      <motion.div
        initial={{ opacity: 0, x: 24, scale: 0.97 }}
        animate={{ opacity: 1, x: 0, scale: 1 }}
        exit={{ opacity: 0, x: 24, scale: 0.97 }}
        transition={{ duration: 0.24 }}
        className={`pointer-events-auto flex w-full flex-col gap-3 rounded-2xl border border-white/15 bg-[#0b1020]/90 p-4 text-left text-slate-100 shadow-2xl backdrop-blur-xl transition-all ${
          mediaPlayer.isMinimized
            ? 'hidden'
            : isExpanded
            ? 'max-h-[80vh] max-w-3xl overflow-y-auto'
            : 'max-h-[62vh] max-w-xl overflow-y-auto'
        }`}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Music className="h-4 w-4" style={{ color: theme.secondaryHex }} />
            <h2 className="font-display text-sm font-semibold text-white">
              AgentX Media Center
            </h2>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] capitalize text-slate-300">
              {mediaPlayer.status.replace('_', ' ')}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              aria-label={isExpanded ? 'Compact Media Center' : 'Expand Media Center'}
              title={isExpanded ? 'Compact' : 'Expand'}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
            <button
              type="button"
              onClick={() => mediaPlayer.setIsMinimized(true)}
              aria-label="Minimize Media Center"
              title="Minimize"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={mediaPlayer.closeMediaCenter}
              aria-label="Close Media Center"
              title="Close"
              className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/20 hover:text-rose-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* YouTube URL / Video ID Form */}
        <form onSubmit={handleLoadYouTube} className="flex items-center gap-2">
          <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-1.5">
            <Video className="h-4 w-4 shrink-0 text-rose-400" />
            <input
              type="text"
              value={ytInput}
              onChange={(e) => setYtInput(e.target.value)}
              placeholder="Paste YouTube video URL or 11-char ID..."
              className="w-full bg-transparent text-xs text-white placeholder-slate-400 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="shrink-0 rounded-xl bg-rose-500/25 px-3 py-1.5 text-xs font-medium text-rose-100 hover:bg-rose-500/35"
          >
            Load Video
          </button>
        </form>

        {/* Video / Audio Player Stage */}
        <div
          ref={playerStageRef}
          className="relative aspect-video w-full overflow-hidden rounded-xl border border-white/10 bg-black/75"
        >
          {/* Official YouTube IFrame API Mount */}
          <div
            ref={mediaPlayer.youtubeContainerRef}
            className={`h-full w-full ${
              mediaPlayer.source === 'youtube' ? 'block' : 'hidden'
            }`}
          />

          {/* Local HTML5 Video / Audio Element */}
          <video
            ref={mediaPlayer.localMediaRef}
            onEnded={mediaPlayer.handleLocalEnded}
            onPlay={() => {
              /* status already synced in hook */
            }}
            className={`h-full w-full object-contain ${
              mediaPlayer.source === 'local' &&
              mediaPlayer.activeTrack?.kind === 'video'
                ? 'block'
                : 'hidden'
            }`}
            controls={false}
          />

          {/* Audio-only visual or empty state */}
          {mediaPlayer.source === 'local' &&
            mediaPlayer.activeTrack?.kind === 'audio' && (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-4 text-center">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-cyan-500/20 text-cyan-300">
                  <Music className="h-6 w-6" />
                </div>
                <p className="text-sm font-medium text-white">
                  {mediaPlayer.activeTrack.cleanTitle}
                </p>
                <p className="text-[11px] text-slate-400">
                  Local Audio · {isPlaying ? 'Playing' : mediaPlayer.status}
                </p>
              </div>
            )}

          {mediaPlayer.source === 'none' && (
            <div className="flex h-full flex-col items-center justify-center gap-1.5 p-4 text-center text-xs text-slate-400">
              <Film className="h-6 w-6 text-slate-500" />
              <span>Paste a YouTube video URL above or pick a local file below.</span>
            </div>
          )}
        </div>

        {mediaPlayer.errorMessage && (
          <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-200">
            {mediaPlayer.errorMessage}
          </p>
        )}

        {/* Playback Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={mediaPlayer.previousTrack}
              aria-label="Previous track"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <SkipBack className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mediaPlayer.seekBy(-10)}
              aria-label="Seek backward 10 seconds"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <Rewind className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                isPlaying ? mediaPlayer.pause() : void mediaPlayer.resume()
              }
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="rounded-lg bg-white/15 p-1.5 text-white hover:bg-white/25"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4" />
              ) : (
                <Play className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={mediaPlayer.stop}
              aria-label="Stop"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <Square className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mediaPlayer.seekBy(10)}
              aria-label="Seek forward 10 seconds"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <FastForward className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={mediaPlayer.nextTrack}
              aria-label="Next track"
              className="rounded-lg p-1.5 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <SkipForward className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => mediaPlayer.setRepeat(!mediaPlayer.repeat)}
              aria-label="Toggle repeat"
              className={`rounded-lg p-1.5 ${
                mediaPlayer.repeat
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mediaPlayer.setShuffle(!mediaPlayer.shuffle)}
              aria-label="Toggle shuffle"
              className={`rounded-lg p-1.5 ${
                mediaPlayer.shuffle
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => mediaPlayer.toggleMute()}
              aria-label={mediaPlayer.isMuted ? 'Unmute' : 'Mute'}
              className="rounded-lg p-1.5 text-slate-300 hover:text-white"
            >
              {mediaPlayer.isMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-rose-300" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={100}
              value={mediaPlayer.volume}
              onChange={(e) => mediaPlayer.setVolumeLevel(Number(e.target.value))}
              aria-label="Media volume"
              className="w-16 accent-cyan-400"
            />
            <button
              type="button"
              onClick={handleFullscreen}
              aria-label="Fullscreen player"
              className="rounded-lg p-1.5 text-slate-300 hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Personal Local Music & Video Library */}
        <div className="space-y-2 rounded-xl border border-white/10 bg-black/30 p-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-slate-300">
              Personal Local Library ({mediaPlayer.localTracks.length})
            </span>
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="audio/*,video/*,.mp3,.wav,.mp4,.webm,.ogg,.m4a"
              onChange={(e) => {
                if (e.target.files) {
                  mediaPlayer.addLocalFiles(e.target.files);
                }
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-medium text-white hover:bg-white/20"
            >
              <FolderPlus className="h-3 w-3 text-cyan-300" />
              <span>Add Audio / Video</span>
            </button>
          </div>

          {mediaPlayer.localTracks.length === 0 ? (
            <p className="text-[10px] text-slate-400">
              No local files selected yet. Files stay private in your browser.
            </p>
          ) : (
            <div className="max-h-28 space-y-1 overflow-y-auto pr-1">
              {mediaPlayer.localTracks.map((track) => {
                const isActive =
                  mediaPlayer.source === 'local' &&
                  mediaPlayer.activeTrack?.id === track.id;
                return (
                  <div
                    key={track.id}
                    className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[11px] ${
                      isActive
                        ? 'bg-cyan-500/20 text-cyan-100'
                        : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => void mediaPlayer.playLocalTrack(track.id)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      {track.kind === 'video' ? (
                        <Film className="h-3 w-3 shrink-0 text-violet-300" />
                      ) : (
                        <Music className="h-3 w-3 shrink-0 text-cyan-300" />
                      )}
                      <span className="truncate">{track.cleanTitle}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => mediaPlayer.removeLocalTrack(track.id)}
                      aria-label={`Remove ${track.cleanTitle}`}
                      className="text-slate-500 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </motion.div>
    </>
  );
};
