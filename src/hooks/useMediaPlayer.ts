import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  LocalMediaTrack,
  MediaPlaybackSource,
  MediaPlaybackStatus,
} from '../types/media';
import {
  describeYouTubeError,
  loadYouTubeIframeApi,
  parseYouTubeVideoId,
  type YTPlayerInstance,
} from '../services/youtubePlayerService';

function cleanTrackName(filename: string): string {
  return filename
    .replace(/\.[^.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function useMediaPlayer(options?: {
  onStatusChange?: (status: MediaPlaybackStatus, source: MediaPlaybackSource) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [source, setSource] = useState<MediaPlaybackSource>('none');
  const [status, setStatusState] = useState<MediaPlaybackStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null);
  const [localTracks, setLocalTracks] = useState<LocalMediaTrack[]>([]);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [volume, setVolumeState] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [shuffle, setShuffle] = useState(false);

  const youtubeContainerRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const localMediaRef = useRef<HTMLVideoElement | null>(null);
  const preDuckVolumeRef = useRef<number | null>(null);
  const volumeRef = useRef(volume);
  const localTracksRef = useRef(localTracks);
  const statusCallbackRef = useRef(options?.onStatusChange);

  useEffect(() => {
    volumeRef.current = volume;
  }, [volume]);

  useEffect(() => {
    localTracksRef.current = localTracks;
  }, [localTracks]);

  useEffect(() => {
    statusCallbackRef.current = options?.onStatusChange;
  }, [options?.onStatusChange]);

  const updateStatus = useCallback(
    (nextStatus: MediaPlaybackStatus, nextSource: MediaPlaybackSource) => {
      setStatusState(nextStatus);
      statusCallbackRef.current?.(nextStatus, nextSource);
    },
    []
  );

  const activeTrack = localTracks.find((t) => t.id === activeTrackId) ?? null;

  const applyVolumeToEngines = useCallback((vol: number, muted: boolean) => {
    const clamped = Math.max(0, Math.min(100, Math.round(vol)));
    if (localMediaRef.current) {
      localMediaRef.current.volume = clamped / 100;
      localMediaRef.current.muted = muted;
    }
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.setVolume(clamped);
        if (muted) ytPlayerRef.current.mute();
        else ytPlayerRef.current.unMute();
      } catch {
        // Ignore if YT player not yet ready
      }
    }
  }, []);

  const setVolumeLevel = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(vol)));
      setVolumeState(clamped);
      applyVolumeToEngines(clamped, isMuted);
    },
    [applyVolumeToEngines, isMuted]
  );

  const adjustVolume = useCallback(
    (delta: number) => {
      setVolumeLevel(volumeRef.current + delta);
    },
    [setVolumeLevel]
  );

  const toggleMute = useCallback(
    (forceMuted?: boolean) => {
      const next = forceMuted ?? !isMuted;
      setIsMuted(next);
      applyVolumeToEngines(volumeRef.current, next);
    },
    [applyVolumeToEngines, isMuted]
  );

  const setVoiceDucking = useCallback(
    (ducked: boolean) => {
      if (ducked) {
        if (preDuckVolumeRef.current === null) {
          preDuckVolumeRef.current = volumeRef.current;
          const duckedVol = Math.min(volumeRef.current, 15);
          applyVolumeToEngines(duckedVol, isMuted);
        }
      } else if (preDuckVolumeRef.current !== null) {
        const restored = preDuckVolumeRef.current;
        preDuckVolumeRef.current = null;
        applyVolumeToEngines(restored, isMuted);
      }
    },
    [applyVolumeToEngines, isMuted]
  );

  const destroyYouTubePlayer = useCallback(() => {
    if (ytPlayerRef.current) {
      try {
        ytPlayerRef.current.destroy();
      } catch {
        // ignore
      }
      ytPlayerRef.current = null;
    }
  }, []);

  const loadYouTubeVideo = useCallback(
    async (urlOrId: string): Promise<{ ok: boolean; error?: string }> => {
      const videoId = parseYouTubeVideoId(urlOrId);
      if (!videoId) {
        const msg = 'Please provide a valid YouTube video URL or 11-character video ID.';
        setErrorMessage(msg);
        updateStatus('error', 'youtube');
        return { ok: false, error: msg };
      }

      if (localMediaRef.current) {
        localMediaRef.current.pause();
      }

      setIsOpen(true);
      setIsMinimized(false);
      setSource('youtube');
      setYoutubeVideoId(videoId);
      setErrorMessage(null);
      updateStatus('loading', 'youtube');

      try {
        const YT = await loadYouTubeIframeApi();

        // Wait one frame for container to mount if just opened
        await new Promise((r) => window.setTimeout(r, 60));
        const hostEl = youtubeContainerRef.current;
        if (!hostEl) {
          return { ok: false, error: 'YouTube player container not ready.' };
        }

        if (ytPlayerRef.current) {
          ytPlayerRef.current.loadVideoById(videoId);
          return { ok: true };
        }

        ytPlayerRef.current = new YT.Player(hostEl, {
          width: '100%',
          height: '100%',
          videoId,
          playerVars: {
            autoplay: 1,
            rel: 0,
            modestbranding: 1,
          },
          events: {
            onReady: (ev) => {
              ev.target.setVolume(volumeRef.current);
              if (isMuted) ev.target.mute();
              ev.target.playVideo();
            },
            onStateChange: (ev) => {
              if (ev.data === YT.PlayerState.PLAYING) {
                setErrorMessage(null);
                updateStatus('playing', 'youtube');
              } else if (ev.data === YT.PlayerState.PAUSED) {
                updateStatus('paused', 'youtube');
              } else if (ev.data === YT.PlayerState.ENDED) {
                updateStatus('ended', 'youtube');
              } else if (ev.data === YT.PlayerState.BUFFERING) {
                updateStatus('loading', 'youtube');
              }
            },
            onAutoplayBlocked: () => {
              setErrorMessage(
                'Browser blocked autoplay. Click Play inside the video player to start.'
              );
              updateStatus('autoplay_blocked', 'youtube');
            },
            onError: (ev) => {
              const msg = describeYouTubeError(ev.data);
              setErrorMessage(msg);
              updateStatus('error', 'youtube');
            },
          },
        });

        return { ok: true };
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to load YouTube Player API.';
        setErrorMessage(msg);
        updateStatus('error', 'youtube');
        return { ok: false, error: msg };
      }
    },
    [isMuted, updateStatus]
  );

  const addLocalFiles = useCallback((files: FileList | File[]) => {
    const arr = Array.from(files);
    const added: LocalMediaTrack[] = arr
      .filter(
        (f) =>
          f.type.startsWith('audio/') ||
          f.type.startsWith('video/') ||
          /\.(mp3|wav|ogg|m4a|flac|mp4|webm)$/i.test(f.name)
      )
      .map((f, idx) => ({
        id: `track-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
        name: f.name,
        cleanTitle: cleanTrackName(f.name),
        kind: f.type.startsWith('video/') || /\.(mp4|webm)$/i.test(f.name)
          ? 'video'
          : 'audio',
        mimeType: f.type || 'audio/mpeg',
        objectUrl: URL.createObjectURL(f),
        sizeBytes: f.size,
      }));

    if (added.length > 0) {
      setLocalTracks((prev) => [...prev, ...added]);
    }
    return added;
  }, []);

  const removeLocalTrack = useCallback(
    (id: string) => {
      setLocalTracks((prev) => {
        const target = prev.find((t) => t.id === id);
        if (target) {
          URL.revokeObjectURL(target.objectUrl);
        }
        return prev.filter((t) => t.id !== id);
      });
      if (activeTrackId === id) {
        setActiveTrackId(null);
        if (source === 'local') {
          updateStatus('idle', 'none');
          setSource('none');
        }
      }
    },
    [activeTrackId, source, updateStatus]
  );

  const findMatchingTrack = useCallback(
    (query: string): LocalMediaTrack | null => {
      const q = query.trim().toLowerCase();
      if (!q || localTracksRef.current.length === 0) return null;
      return (
        localTracksRef.current.find(
          (t) =>
            t.cleanTitle.toLowerCase() === q || t.name.toLowerCase() === q
        ) ??
        localTracksRef.current.find(
          (t) =>
            t.cleanTitle.toLowerCase().includes(q) ||
            t.name.toLowerCase().includes(q)
        ) ??
        null
      );
    },
    []
  );

  const playLocalTrack = useCallback(
    async (trackId: string): Promise<{ ok: boolean; error?: string }> => {
      const track = localTracksRef.current.find((t) => t.id === trackId);
      if (!track) {
        return { ok: false, error: 'Selected track not found in library.' };
      }

      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.pauseVideo();
        } catch {
          // ignore
        }
      }

      setIsOpen(true);
      setSource('local');
      setActiveTrackId(track.id);
      setErrorMessage(null);
      updateStatus('loading', 'local');

      await new Promise((r) => window.setTimeout(r, 40));
      const el = localMediaRef.current;
      if (!el) {
        return { ok: false, error: 'Media element unavailable.' };
      }

      try {
        if (el.src !== track.objectUrl) {
          el.src = track.objectUrl;
        }
        el.volume = volumeRef.current / 100;
        el.muted = isMuted;
        await el.play();
        updateStatus('playing', 'local');
        return { ok: true };
      } catch {
        const msg = 'Playback paused by browser. Click Play to start.';
        setErrorMessage(msg);
        updateStatus('autoplay_blocked', 'local');
        return { ok: false, error: msg };
      }
    },
    [isMuted, updateStatus]
  );

  const pause = useCallback(() => {
    if (source === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.pauseVideo();
      updateStatus('paused', 'youtube');
    } else if (source === 'local' && localMediaRef.current) {
      localMediaRef.current.pause();
      updateStatus('paused', 'local');
    }
  }, [source, updateStatus]);

  const resume = useCallback(async () => {
    if (source === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.playVideo();
    } else if (source === 'local' && localMediaRef.current) {
      try {
        await localMediaRef.current.play();
        updateStatus('playing', 'local');
      } catch {
        updateStatus('autoplay_blocked', 'local');
      }
    }
  }, [source, updateStatus]);

  const stop = useCallback(() => {
    if (source === 'youtube' && ytPlayerRef.current) {
      ytPlayerRef.current.stopVideo();
    }
    if (localMediaRef.current) {
      localMediaRef.current.pause();
      localMediaRef.current.currentTime = 0;
    }
    updateStatus('idle', source);
  }, [source, updateStatus]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (source === 'youtube' && ytPlayerRef.current) {
        const cur = ytPlayerRef.current.getCurrentTime();
        ytPlayerRef.current.seekTo(Math.max(0, cur + deltaSeconds), true);
      } else if (source === 'local' && localMediaRef.current) {
        localMediaRef.current.currentTime = Math.max(
          0,
          localMediaRef.current.currentTime + deltaSeconds
        );
      }
    },
    [source]
  );

  const nextTrack = useCallback(() => {
    const list = localTracksRef.current;
    if (list.length === 0) return;
    const idx = list.findIndex((t) => t.id === activeTrackId);
    let nextIdx = idx < 0 ? 0 : (idx + 1) % list.length;
    if (shuffle && list.length > 1) {
      nextIdx = Math.floor(Math.random() * list.length);
      if (nextIdx === idx) nextIdx = (idx + 1) % list.length;
    }
    void playLocalTrack(list[nextIdx].id);
  }, [activeTrackId, playLocalTrack, shuffle]);

  const previousTrack = useCallback(() => {
    const list = localTracksRef.current;
    if (list.length === 0) return;
    const idx = list.findIndex((t) => t.id === activeTrackId);
    const prevIdx = idx <= 0 ? list.length - 1 : idx - 1;
    void playLocalTrack(list[prevIdx].id);
  }, [activeTrackId, playLocalTrack]);

  const handleLocalEnded = useCallback(() => {
    if (repeat && localMediaRef.current) {
      localMediaRef.current.currentTime = 0;
      void localMediaRef.current.play().catch(() => {});
      return;
    }
    if (localTracksRef.current.length > 1) {
      nextTrack();
    } else {
      updateStatus('ended', 'local');
    }
  }, [nextTrack, repeat, updateStatus]);

  const closeMediaCenter = useCallback(() => {
    stop();
    destroyYouTubePlayer();
    setIsOpen(false);
    setIsMinimized(false);
    setSource('none');
    setYoutubeVideoId(null);
    setErrorMessage(null);
    updateStatus('idle', 'none');
  }, [destroyYouTubePlayer, stop, updateStatus]);

  // Revoke object URLs and destroy YT player on unmount
  useEffect(() => {
    return () => {
      destroyYouTubePlayer();
      localTracksRef.current.forEach((t) => URL.revokeObjectURL(t.objectUrl));
    };
  }, [destroyYouTubePlayer]);

  return {
    isOpen,
    setIsOpen,
    isMinimized,
    setIsMinimized,
    source,
    status,
    errorMessage,
    youtubeVideoId,
    youtubeContainerRef,
    localMediaRef,
    localTracks,
    activeTrack,
    volume,
    isMuted,
    repeat,
    shuffle,
    setRepeat,
    setShuffle,
    loadYouTubeVideo,
    addLocalFiles,
    removeLocalTrack,
    findMatchingTrack,
    playLocalTrack,
    pause,
    resume,
    stop,
    seekBy,
    nextTrack,
    previousTrack,
    setVolumeLevel,
    adjustVolume,
    toggleMute,
    setVoiceDucking,
    handleLocalEnded,
    closeMediaCenter,
  };
}
