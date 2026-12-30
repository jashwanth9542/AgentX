import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from 'framer-motion';
import {
  Activity,
  Calendar,
  CloudRain,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Moon,
  Music,
  Radio,
  Rocket,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Sunset,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { USER_MOOD_OPTIONS } from '../../config/personalities';
import { PERSONALITY_MODE_ORDER, PERSONALITY_THEMES } from '../../config/themes';
import { useAmbientAudio } from '../../hooks/useAmbientAudio';
import { useChameleonEngine } from '../../hooks/useChameleonEngine';
import { useCompanionRoaming } from '../../hooks/useCompanionRoaming';
import { DEMO_MISSION_OBJECTIVE } from '../../services/executionService';
import { useAgentX } from '../../state/AgentXContext';
import type { MovementMode, RoomEnvironmentPreset } from '../../types/agentx';
import { CommandInputBar } from '../companion/CommandInputBar';
import { CompanionRobot } from '../companion/CompanionRobot';
import { QuickActions } from '../companion/QuickActions';
import { TrySayingBar } from '../companion/TrySayingBar';
import { getTimeAwarePersonalizedGreeting } from '../../config/familyProfiles';
import { ScamGuardWorkspace } from '../companion/ScamGuardWorkspace';
import { MediaCenterWorkspace } from '../media/MediaCenterWorkspace';
import { AgentXVisionWorkspace } from '../vision/AgentXVisionWorkspace';
import { MediLensWorkspace } from '../medilens/MediLensWorkspace';
import { DailyAssistantWorkspace } from './DailyAssistantWorkspace';
import { SmartWorkspacePanel } from './SmartWorkspacePanel';
import { HolographicWorkspace } from './HolographicWorkspace';
import { PlanMyDayWorkspace } from './PlanMyDayWorkspace';
import { StudioClockAndBriefing } from './StudioClockAndBriefing';
import { resolveRoomEnvironment } from './roomPalette';

const ENV_CYCLE: RoomEnvironmentPreset[] = [
  'cozy-midnight',
  'rainy-evening',
  'sunny-morning',
  'golden-sunset',
];

const ENV_DISPLAY: Record<
  Exclude<RoomEnvironmentPreset, 'auto'>,
  { label: string; icon: React.ReactNode }
> = {
  'cozy-midnight': {
    label: 'Cozy Night',
    icon: <Moon className="h-3.5 w-3.5 text-violet-300" />,
  },
  'rainy-evening': {
    label: 'Rainy Evening',
    icon: <CloudRain className="h-3.5 w-3.5 text-sky-300" />,
  },
  'sunny-morning': {
    label: 'Morning Sunlight',
    icon: <Sun className="h-3.5 w-3.5 text-amber-300" />,
  },
  'golden-sunset': {
    label: 'Golden Sunset',
    icon: <Sunset className="h-3.5 w-3.5 text-orange-300" />,
  },
};

const CITY_BOKEH_LIGHTS = [
  { id: 1, x: '16%', y: '58%', color: '#fde68a', delay: 0 },
  { id: 2, x: '28%', y: '52%', color: '#67e8f9', delay: 0.8 },
  { id: 3, x: '44%', y: '48%', color: '#fde68a', delay: 1.5 },
  { id: 4, x: '56%', y: '56%', color: '#a5f3fc', delay: 0.4 },
  { id: 5, x: '68%', y: '44%', color: '#fed7aa', delay: 1.2 },
  { id: 6, x: '81%', y: '54%', color: '#67e8f9', delay: 1.9 },
];

const ROOM_MOTES = [
  { id: 1, x: '24%', y: '36%', delay: 0 },
  { id: 2, x: '42%', y: '28%', delay: 1.2 },
  { id: 3, x: '60%', y: '34%', delay: 0.6 },
  { id: 4, x: '72%', y: '46%', delay: 1.8 },
];

export const VirtualHangoutRoom: React.FC = () => {
  const {
    theme,
    personalityMode,
    setPersonalityMode,
    selectedMood,
    companionMood,
    setCompanionMood,
    triggerDemoState,
    cuteQuirk,
    setCuteQuirk,
    chameleonSettings,
    updateChameleonSettings,
    easyModeSettings,
    updateEasyModeSettings,
    handsFreeStatus,
    startPythonHandsFree,
    stopPythonHandsFree,
    scamGuardOpen,
    setScamGuardOpen,
    visionOpen,
    dailyAssistantOpen,
    mediLensOpen,
    movementMode,
    setMovementMode,
    roomEnvironment,
    setRoomEnvironment,
    homepageStyle,
    setHomepageStyle,
    isStudioFullscreen,
    enterStudioFullscreen,
    exitStudioFullscreen,
    studentProfile,
    setActiveNav,
    enterLiveMode,
    setMobileActivityOpen,
    conversationMessages,
    commandInput,
    voice,
    mediaPlayer,
    speechLocale,
    autoListenOnOpen,
    setAutoListenOnOpen,
    activateAgentXSession,
    missionController,
    studyTasks,
    isPlanMyDayOpen,
    setPlanMyDayOpen,
    smartWorkspace,
    isTabHidden,
    lowPerformanceMode,
    lastDemoNotice,
    authSession,
    logoutAccount,
    commandDiagnostic,
  } = useAgentX();

  const prefersReducedMotion = useReducedMotion();
  const paused = Boolean(prefersReducedMotion || isTabHidden || lowPerformanceMode);

  const { isAmbientPlaying, toggleAmbientAudio } = useAmbientAudio();
  const [workspaceDismissed, setWorkspaceDismissed] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [voiceDiagOpen, setVoiceDiagOpen] = useState(false);
  const [isHoveringRobot, setIsHoveringRobot] = useState(false);
  const robotAnchorRef = useRef<HTMLDivElement | null>(null);

  const { mission, startDemoMission } = missionController;
  const showHolographicWorkspace =
    !isPlanMyDayOpen && mission.status !== 'idle' && !workspaceDismissed;
  const showMediaWorkspace =
    mediaPlayer.isOpen &&
    !mediaPlayer.isMinimized &&
    !isPlanMyDayOpen &&
    !showHolographicWorkspace &&
    !scamGuardOpen &&
    !visionOpen &&
    !dailyAssistantOpen &&
    !mediLensOpen;
  const showSmartWorkspace =
    Boolean(smartWorkspace) &&
    !isPlanMyDayOpen &&
    !showHolographicWorkspace &&
    !showMediaWorkspace &&
    !scamGuardOpen &&
    !visionOpen &&
    !dailyAssistantOpen &&
    !mediLensOpen;
  const isSplitStage =
    isPlanMyDayOpen ||
    showHolographicWorkspace ||
    showMediaWorkspace ||
    showSmartWorkspace ||
    scamGuardOpen ||
    visionOpen ||
    dailyAssistantOpen ||
    mediLensOpen;

  const onDestinationRef = useRef<() => void>(() => {});

  const roaming = useCompanionRoaming({
    movementMode,
    isBusyOrSplit: isSplitStage,
    isUserInteracting:
      voice.isListening || voice.isSpeaking || commandInput.trim().length > 0,
    isSleeping: companionMood === 'sleeping',
    isPaused: Boolean(prefersReducedMotion || isTabHidden || lowPerformanceMode),
    isHoveringRobot,
    anchorRef: robotAnchorRef,
    onQuirk: setCuteQuirk,
    onMoodHint: triggerDemoState,
    onDestination: () => onDestinationRef.current(),
  });

  const chameleon = useChameleonEngine({
    x: roaming.x,
    y: roaming.y,
    isDragging: roaming.isDragging,
    companionMood,
    cuteQuirk,
    settings: chameleonSettings,
    theme,
    isPaused: Boolean(prefersReducedMotion || isTabHidden || lowPerformanceMode),
  });

  useEffect(() => {
    onDestinationRef.current = chameleon.pickDestinationPalette;
  }, [chameleon.pickDestinationPalette]);

  // Lagged spring for subtle luminous movement trail
  const trailX = useSpring(roaming.x, { stiffness: 20, damping: 16 });
  const trailY = useSpring(roaming.y, { stiffness: 20, damping: 16 });

  const handleRobotPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isSplitStage || prefersReducedMotion) return;
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const initX = roaming.x.get();
    const initY = roaming.y.get();
    let lastClientX = startClientX;
    let lastTime = performance.now();
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startClientX;
      const dy = ev.clientY - startClientY;
      if (!moved && Math.hypot(dx, dy) > 6) {
        moved = true;
        roaming.handleDragStart();
      }
      if (moved) {
        const now = performance.now();
        const dt = Math.max(now - lastTime, 16);
        const vx = ((ev.clientX - lastClientX) / dt) * 1000;
        roaming.handleDrag(initX + dx, initY + dy, vx);
        lastClientX = ev.clientX;
        lastTime = now;
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (moved) {
        roaming.handleDragEnd();
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const completedCount = studyTasks.filter((t) => t.completed).length;

  // Subtle mouse-based environmental parallax
  const rawPx = useMotionValue(0);
  const rawPy = useMotionValue(0);
  const parallaxX = useSpring(rawPx, { stiffness: 70, damping: 24 });
  const parallaxY = useSpring(rawPy, { stiffness: 70, damping: 24 });

  useEffect(() => {
    if (paused) {
      rawPx.set(0);
      rawPy.set(0);
      return;
    }

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      rawPx.set(nx * -10);
      rawPy.set(ny * -6);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, [paused, rawPx, rawPy]);

  const resolvedEnv = useMemo(
    () =>
      roomEnvironment === 'auto'
        ? 'cozy-midnight'
        : resolveRoomEnvironment(roomEnvironment),
    [roomEnvironment]
  );

  const cycleEnvironment = () => {
    const idx = ENV_CYCLE.indexOf(resolvedEnv);
    const next = ENV_CYCLE[(idx + 1) % ENV_CYCLE.length];
    setRoomEnvironment(next);
  };

  const handleLaunchStudioMission = () => {
    setPlanMyDayOpen(false);
    setWorkspaceDismissed(false);
    startDemoMission(DEMO_MISSION_OBJECTIVE);
  };

  const moodMeta = USER_MOOD_OPTIONS.find((m) => m.id === selectedMood);
  const moodTint = moodMeta?.accentTint ?? theme.accentHex;

  const displayName =
    studentProfile.nickname.trim() ||
    (personalityMode === 'mava'
      ? 'Mava'
      : personalityMode === 'bestie'
      ? 'Bestie'
      : 'friend');

  const secondaryPrompt =
    personalityMode === 'study'
      ? 'What are we mastering today?'
      : personalityMode === 'professional'
      ? 'What would you like to accomplish?'
      : 'What shall we do today?';

  const envMeta = ENV_DISPLAY[resolvedEnv];
  const latestBubble =
    lastDemoNotice ||
    conversationMessages[conversationMessages.length - 1]?.text ||
    null;

  const voiceStatusLabel =
    voice.voicePhase === 'speaking'
      ? 'Speaking'
      : voice.voicePhase === 'processing'
      ? 'Processing'
      : voice.isRecognitionRunning && voice.voicePhase === 'command_listening'
      ? 'Listening'
      : voice.isRecognitionRunning && voice.voicePhase === 'followup_listening'
      ? 'Waiting for your reply'
      : voice.isRecognitionRunning && voice.voicePhase === 'wake_listening'
      ? 'Waiting for Hey Mama'
      : 'Voice disabled';

  return (
    <div className="relative flex h-full min-h-0 w-full flex-col justify-between overflow-hidden bg-[#0a0810] select-none">
      {/* === COZY REALISTIC STUDIO BACKGROUND + PARALLAX === */}
      <motion.div
        className="pointer-events-none absolute -inset-4 overflow-hidden"
        style={{ x: parallaxX, y: parallaxY }}
      >
        <img
          src="./studio-night.jpg"
          alt=""
          className="h-full w-full object-cover object-center transition-all duration-1000"
          style={{
            filter:
              resolvedEnv === 'sunny-morning'
                ? 'brightness(1.12) saturate(1.06) contrast(1.02)'
                : resolvedEnv === 'golden-sunset'
                ? 'brightness(1.04) sepia(0.22) saturate(1.18)'
                : resolvedEnv === 'rainy-evening'
                ? 'brightness(0.88) hue-rotate(6deg) saturate(0.95)'
                : 'brightness(0.98) contrast(1.03)',
          }}
        />

        {/* Tasteful Illuminated AgentX Wall Logo */}
        <div
          className="pointer-events-none absolute top-[11%] left-[19.5%] hidden text-left opacity-85 lg:block"
          style={{
            textShadow: `0 0 18px rgba(${theme.accentRgb}, 0.55), 0 0 28px rgba(251, 191, 36, 0.3)`,
          }}
        >
          <span className="font-display text-sm font-bold tracking-[0.22em] text-amber-50/90 uppercase">
            Agent<span style={{ color: theme.secondaryHex }}>X</span>
          </span>
        </div>

        {/* Cozy Warm Amber Desk Lamp + Soft Lavender/Purple Ambient Lighting */}
        <motion.div
          animate={
            paused
              ? { opacity: lowPerformanceMode ? 0.2 : 0.36 }
              : { opacity: [0.3, 0.44, 0.3] }
          }
          transition={{ duration: 8, repeat: Infinity, ease: 'easeInOut' }}
          className="absolute inset-0 mix-blend-screen transition-colors duration-1000"
          style={{
            background: `radial-gradient(circle at 76% 48%, rgba(251, 146, 60, 0.28) 0%, transparent 40%), radial-gradient(circle at 22% 35%, rgba(${theme.accentRgb}, 0.26) 0%, transparent 44%), radial-gradient(circle at 50% 62%, ${moodTint}1e 0%, transparent 52%)`,
          }}
        />

        {/* Window-Restricted Living City Lights & Rain */}
        <div className="pointer-events-none absolute top-[14%] left-[31%] h-[48%] w-[38%] overflow-hidden">
          {!paused &&
            CITY_BOKEH_LIGHTS.map((b) => (
              <motion.span
                key={b.id}
                className="absolute h-1.5 w-1.5 rounded-full"
                style={{
                  left: b.x,
                  top: b.y,
                  backgroundColor: b.color,
                  boxShadow: `0 0 8px ${b.color}`,
                }}
                animate={{ opacity: [0.15, 0.85, 0.15] }}
                transition={{
                  duration: 3 + (b.id % 3),
                  delay: b.delay,
                  repeat: Infinity,
                  ease: 'easeInOut',
                }}
              />
            ))}

          {resolvedEnv === 'rainy-evening' && !paused && (
            <svg viewBox="0 0 300 200" className="h-full w-full opacity-45">
              {[24, 58, 92, 128, 165, 202, 238, 272].map((rx, idx) => (
                <motion.line
                  key={rx}
                  x1={rx}
                  y1="0"
                  x2={rx - 10}
                  y2="28"
                  stroke="#cbd5ff"
                  strokeWidth="1.2"
                  animate={{ y: [-30, 220] }}
                  transition={{
                    duration: 0.95 + (idx % 3) * 0.22,
                    delay: idx * 0.11,
                    repeat: Infinity,
                    ease: 'linear',
                  }}
                />
              ))}
            </svg>
          )}
        </div>

        {/* Smart Desk Monitor Readout */}
        <div className="pointer-events-none absolute top-[41.5%] left-[76.8%] h-[16%] w-[20.5%] overflow-hidden rounded-md">
          {!paused && (
            <motion.div
              animate={{ x: ['-100%', '200%'] }}
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
              className="h-full w-1/2 -skew-x-12 opacity-35 mix-blend-screen"
              style={{
                background: `linear-gradient(90deg, transparent, rgba(251,191,36,0.45), rgba(${theme.accentRgb}, 0.4), transparent)`,
              }}
            />
          )}
          <div className="absolute right-2 bottom-1.5 hidden rounded bg-black/65 px-2 py-0.5 text-[9px] text-slate-200 backdrop-blur-sm xl:block">
            <span className="font-mono-tech text-amber-200">
              {completedCount}/{studyTasks.length}
            </span>{' '}
            tasks
          </div>
        </div>

        {/* Warm Sunlight / Sunset Beams */}
        {(resolvedEnv === 'sunny-morning' || resolvedEnv === 'golden-sunset') && (
          <div
            className="absolute inset-0 transition-opacity duration-1000"
            style={{
              background:
                resolvedEnv === 'golden-sunset'
                  ? 'linear-gradient(125deg, rgba(255,158,94,0.24) 15%, rgba(251,146,60,0.08) 48%, transparent 72%)'
                  : 'linear-gradient(125deg, rgba(254,240,199,0.22) 15%, rgba(186,230,253,0.08) 48%, transparent 72%)',
            }}
          />
        )}

        {/* Subtle Atmospheric Motes */}
        {!paused &&
          ROOM_MOTES.map((m) => (
            <motion.span
              key={m.id}
              className="absolute h-1 w-1 rounded-full bg-amber-100/35"
              style={{ left: m.x, top: m.y }}
              animate={{ y: [0, -12, 0], opacity: [0.15, 0.45, 0.15] }}
              transition={{
                duration: 7 + m.id,
                delay: m.delay,
                repeat: Infinity,
                ease: 'easeInOut',
              }}
            />
          ))}

        {/* Soft Cozy Vignette */}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(8,6,14,0.52) 0%, rgba(8,6,14,0.1) 34%, rgba(8,6,14,0.16) 66%, rgba(8,6,14,0.72) 100%)',
          }}
        />
      </motion.div>

      {/* === INTERACTIVE ROOM HOTSPOTS (Only when workspace is closed) === */}
      {!isSplitStage && (
        <div className="pointer-events-none absolute inset-0 z-10 hidden md:block">
          <button
            type="button"
            onMouseEnter={() => setCompanionMood('curious')}
            onMouseLeave={() => setCompanionMood('idle')}
            onClick={() => setActiveNav('memory')}
            aria-label="Bookshelf — Open Memory"
            className="group pointer-events-auto absolute top-[8%] left-[1%] h-[76%] w-[13%] cursor-pointer rounded-xl transition-all hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
              Memory
            </span>
          </button>

          <button
            type="button"
            onMouseEnter={() => setCompanionMood('curious')}
            onMouseLeave={() => setCompanionMood('idle')}
            onClick={() => setActiveNav('student-autopilot')}
            aria-label="Wall clock — Open Focus Timer"
            className="group pointer-events-auto absolute top-[22%] left-[14.5%] h-[18%] w-[6.5%] cursor-pointer rounded-full transition-all hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
              Focus Timer
            </span>
          </button>

          <button
            type="button"
            onClick={cycleEnvironment}
            aria-label="Panoramic window — Switch Studio Lighting"
            className="group pointer-events-auto absolute top-[14%] left-[29%] h-[46%] w-[40%] cursor-pointer rounded-xl transition-all hover:bg-white/[0.02] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
              {envMeta.label}
            </span>
          </button>

          <button
            type="button"
            onMouseEnter={() => setCompanionMood('curious')}
            onMouseLeave={() => setCompanionMood('idle')}
            onClick={() => setActiveNav('agent-workspace')}
            aria-label="Gaming computer — Open Mission Control"
            className="group pointer-events-auto absolute top-[38%] left-[76%] h-[22%] w-[22%] cursor-pointer rounded-xl transition-all hover:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span className="pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/75 px-3 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
              Mission Control
            </span>
          </button>

          <button
            type="button"
            onMouseEnter={() => setCompanionMood('curious')}
            onMouseLeave={() => setCompanionMood('idle')}
            onClick={() => setPlanMyDayOpen(true)}
            aria-label="Smart desk — Open Plan My Day"
            className="group pointer-events-auto absolute top-[61%] left-[72%] h-[26%] w-[26%] cursor-pointer rounded-xl transition-all hover:bg-white/[0.04] focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
          >
            <span className="pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full border border-white/15 bg-black/80 px-3 py-1 text-[11px] font-medium text-white opacity-0 backdrop-blur-md transition-opacity group-hover:opacity-100">
              Plan My Day ({completedCount}/{studyTasks.length})
            </span>
          </button>
        </div>
      )}

      {/* === SIMPLIFIED TOP TOOLBAR === */}
      <div className="relative z-30 flex w-full flex-wrap items-center justify-between gap-2 px-4 pt-3 sm:px-6 sm:pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {/* Personality Selector */}
          <div
            className="flex items-center gap-1 rounded-full border border-white/10 bg-black/45 p-1 backdrop-blur-md"
            role="group"
            aria-label="Personality Mode"
          >
            {PERSONALITY_MODE_ORDER.map((modeId) => {
              const m = PERSONALITY_THEMES[modeId];
              const active = modeId === personalityMode;
              return (
                <button
                  key={modeId}
                  type="button"
                  onClick={() => setPersonalityMode(modeId)}
                  className={`relative rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    active ? 'text-white' : 'text-white/65 hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-personality-pill"
                      className="absolute inset-0 rounded-full bg-white/15"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <span
                      className="h-1.5 w-1.5 rounded-full"
                      style={{ backgroundColor: m.accentHex }}
                    />
                    {m.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>

          <StudioClockAndBriefing />

          <span className="hidden rounded-full bg-black/35 px-2 py-0.5 text-[10px] text-slate-400 md:inline">
            Demo Mode
          </span>
        </div>

        {/* Right Primary Actions + Grouped Studio Menu */}
        <div className="relative flex items-center gap-2">
          {/* Media Center + Featured Primary Action: Plan My Day */}
          <button
            type="button"
            onClick={() => {
              setPlanMyDayOpen(false);
              mediaPlayer.setIsOpen(true);
              mediaPlayer.setIsMinimized(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
              mediaPlayer.isOpen
                ? 'border-cyan-300/45 bg-cyan-500/20 text-cyan-100'
                : 'border-white/15 bg-black/55 text-slate-200 hover:bg-black/75'
            }`}
          >
            <Music className="h-3.5 w-3.5 text-cyan-300" />
            <span className="hidden sm:inline">Media</span>
          </button>

          <button
            type="button"
            onClick={() => setPlanMyDayOpen(!isPlanMyDayOpen)}
            className="inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold text-white backdrop-blur-md transition-all hover:brightness-110"
            style={{
              background: `linear-gradient(135deg, rgba(${theme.accentRgb}, 0.48), rgba(251, 146, 60, 0.35))`,
              borderColor: `rgba(${theme.accentRgb}, 0.65)`,
            }}
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>Plan My Day</span>
          </button>

          {/* Compact Hands-Free Mode Toggle */}
          <button
            type="button"
            onClick={() => {
              if (handsFreeStatus.handsFreeEnabled) {
                void stopPythonHandsFree();
              } else {
                void startPythonHandsFree();
              }
            }}
            title={
              handsFreeStatus.handsFreeEnabled
                ? 'Disable Hands-Free ("Hey Bro")'
                : 'Enable Hands-Free ("Hey Bro")'
            }
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium backdrop-blur-md transition-colors ${
              handsFreeStatus.handsFreeEnabled
                ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                : 'border-white/15 bg-black/50 text-slate-200 hover:bg-black/70'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                handsFreeStatus.status === 'listening'
                  ? 'animate-ping bg-cyan-300'
                  : handsFreeStatus.handsFreeEnabled
                  ? 'bg-emerald-400'
                  : 'bg-slate-500'
              }`}
            />
            <span className="hidden md:inline">
              {handsFreeStatus.status === 'waiting_wake'
                ? 'Waiting: Hey Bro'
                : handsFreeStatus.status === 'listening'
                ? 'Listening'
                : handsFreeStatus.status === 'speaking'
                ? 'Speaking'
                : handsFreeStatus.status === 'error'
                ? 'Mic Notice'
                : 'Hands-Free'}
            </span>
          </button>

          <button
            type="button"
            onClick={enterLiveMode}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-black/50 px-3 py-1.5 text-xs font-medium text-white backdrop-blur-md transition-colors hover:bg-black/70"
          >
            <Radio className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
            <span className="hidden sm:inline">AgentX Live</span>
          </button>

          {/* Grouped Secondary Studio Controls Menu */}
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-label="Studio settings menu"
            className="rounded-full border border-white/15 bg-black/50 p-2 text-slate-200 backdrop-blur-md transition-colors hover:bg-black/70 hover:text-white"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
          </button>

          <AnimatePresence>
            {menuOpen && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setMenuOpen(false)}
                />
                <motion.div
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  className="glass-panel absolute top-11 right-0 z-40 w-60 space-y-1.5 rounded-2xl p-2.5 text-left text-xs"
                >
                  <button
                    type="button"
                    onClick={() => {
                      cycleEnvironment();
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2">
                      {envMeta.icon}
                      Lighting
                    </span>
                    <span className="text-[10px] text-slate-400">{envMeta.label}</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleAmbientAudio}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <span className="flex items-center gap-2">
                      {isAmbientPlaying ? (
                        <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5 text-slate-400" />
                      )}
                      Ambient Audio
                    </span>
                    <span className="text-[10px] text-slate-400">
                      {isAmbientPlaying ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setScamGuardOpen(true);
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
                    <span>Scam Guard</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      handleLaunchStudioMission();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <Rocket className="h-3.5 w-3.5" style={{ color: theme.accentHex }} />
                    <span>Holographic Mission</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setMobileActivityOpen(true);
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <Activity className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
                    <span>Activity Telemetry</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHomepageStyle(
                        homepageStyle === 'virtual-world' ? 'classic' : 'virtual-world'
                      );
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    <span>Homepage Style</span>
                    <span className="text-[10px] text-slate-400">
                      {homepageStyle === 'virtual-world' ? 'Studio' : 'Classic'}
                    </span>
                  </button>

                  {/* Movement Mode Selector + Reset Position */}
                  <div className="border-t border-white/10 pt-2">
                    <div className="mb-1.5 flex items-center justify-between px-1 text-[11px] text-slate-400">
                      <span>Robot Movement</span>
                      <button
                        type="button"
                        onClick={() => {
                          roaming.resetPosition();
                          setMenuOpen(false);
                        }}
                        className="text-[10px] text-cyan-300 hover:underline"
                      >
                        Reset Position
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'follow-me', label: 'Follow Me' },
                          { id: 'playful', label: 'Playful' },
                          { id: 'free-roam', label: 'Free Roam' },
                          { id: 'calm', label: 'Calm' },
                        ] as { id: MovementMode; label: string }[]
                      ).map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setMovementMode(m.id)}
                          className={`rounded-lg py-1 text-[10px] font-medium transition-colors ${
                            movementMode === m.id
                              ? 'bg-white/20 text-white'
                              : 'bg-white/[0.04] text-slate-400 hover:text-white'
                          }`}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Easy Mode Quick Toggle */}
                  <div className="flex items-center justify-between px-1 pt-1">
                    <span className="text-[11px] text-slate-300">Easy Mode</span>
                    <button
                      type="button"
                      onClick={() => {
                        updateEasyModeSettings({ enabled: !easyModeSettings.enabled });
                        setMenuOpen(false);
                      }}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                        easyModeSettings.enabled
                          ? 'bg-emerald-500/30 text-emerald-200'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {easyModeSettings.enabled ? 'On' : 'Off'}
                    </button>
                  </div>

                  {/* Chameleon Mode Quick Toggle */}
                  <div className="flex items-center justify-between border-t border-white/10 pt-2 px-1">
                    <span className="text-[11px] text-slate-300">Chameleon Mode</span>
                    <button
                      type="button"
                      onClick={() =>
                        updateChameleonSettings({ enabled: !chameleonSettings.enabled })
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                        chameleonSettings.enabled
                          ? 'bg-violet-500/30 text-violet-200'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {chameleonSettings.enabled ? 'On' : 'Off'}
                    </button>
                  </div>

                  {/* Persistent Hands-Free Auto-Listen Preference */}
                  <div className="border-t border-white/10 pt-2 px-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-300">
                        Automatically listen when AgentX opens
                      </span>
                      <button
                        type="button"
                        onClick={() => setAutoListenOnOpen(!autoListenOnOpen)}
                        className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-medium ${
                          autoListenOnOpen
                            ? 'bg-cyan-500/30 text-cyan-200'
                            : 'bg-white/10 text-slate-400'
                        }`}
                      >
                        {autoListenOnOpen ? 'On' : 'Off'}
                      </button>
                    </div>
                    <p className="text-[9px] leading-snug text-slate-400">
                      Uses browser speech recognition only when active. No audio recordings are stored.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (isStudioFullscreen) {
                        exitStudioFullscreen();
                      } else {
                        enterStudioFullscreen();
                      }
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-slate-200 hover:bg-white/10"
                  >
                    {isStudioFullscreen ? (
                      <>
                        <Minimize2 className="h-3.5 w-3.5" />
                        <span>Exit Full-Screen</span>
                      </>
                    ) : (
                      <>
                        <Maximize2 className="h-3.5 w-3.5" />
                        <span>Full-Screen Studio</span>
                      </>
                    )}
                  </button>
                </motion.div>
              </>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* === CENTER STAGE: GREETING + ROBOT + WORKSPACE === */}
      <div className="pointer-events-none relative z-20 my-auto flex w-full max-w-5xl flex-col items-center self-center px-4 text-center">
        {!isSplitStage && (
          <AnimatePresence mode="wait">
            <motion.div
              key={`${personalityMode}-${displayName}`}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.28 }}
              className="mb-6 space-y-0.5 drop-shadow-[0_4px_20px_rgba(0,0,0,0.88)] sm:mb-8"
            >
              <p className="font-display inline-flex flex-wrap items-center gap-1.5 text-sm font-medium text-amber-100/90 sm:text-base">
                <Sparkles className="h-3.5 w-3.5" style={{ color: theme.secondaryHex }} />
                <span>
                  {
                    getTimeAwarePersonalizedGreeting({
                      displayName: studentProfile.nickname || studentProfile.name,
                      isGuest: authSession?.mode === 'guest',
                      pendingTaskCount: studyTasks.filter((t) => !t.completed && !t.isDemo).length,
                    }).headline
                  }
                </span>
                {authSession?.mode === 'guest' && (
                  <button
                    type="button"
                    onClick={() => void logoutAccount()}
                    className="ml-2 rounded-full border border-teal-300/35 bg-teal-500/15 px-2.5 py-0.5 text-[11px] font-medium text-teal-100 hover:bg-teal-500/25"
                  >
                    Guest Mode · Create account
                  </button>
                )}
              </p>
              <h1 className="font-display text-2xl font-bold tracking-tight text-white sm:text-4xl">
                {voice.isRecognitionRunning && voice.voicePhase === 'wake_listening'
                  ? 'Say Hey Mama to start'
                  : secondaryPrompt}
              </h1>
              <p className="text-xs text-slate-300/90">
                {
                  getTimeAwarePersonalizedGreeting({
                    displayName: studentProfile.nickname || studentProfile.name,
                    isGuest: authSession?.mode === 'guest',
                    pendingTaskCount: studyTasks.filter((t) => !t.completed && !t.isDemo).length,
                  }).subline
                }
              </p>
            </motion.div>
          </AnimatePresence>
        )}

        {/* Robot + Side Workspace Split */}
        <div
          ref={robotAnchorRef}
          className={`relative flex w-full items-center justify-center gap-6 ${
            isSplitStage ? 'flex-col md:flex-row md:justify-evenly' : 'flex-col'
          }`}
        >
          {/* Luminous Movement Trail (fades naturally when movement stops) */}
          {!isSplitStage &&
            chameleonSettings.enabled &&
            chameleonSettings.trailsEnabled &&
            !paused && (
              <motion.div
                style={{
                  x: trailX,
                  y: trailY,
                  background: `radial-gradient(circle, var(--ax-cham-eye, ${theme.secondaryHex}) 0%, var(--ax-cham-accent, ${theme.accentHex}) 45%, transparent 72%)`,
                }}
                animate={{
                  opacity: chameleon.isMovingFast
                    ? 0.34 * chameleonSettings.glowIntensity
                    : 0,
                  scale: chameleon.isMovingFast ? 1.05 : 0.75,
                }}
                transition={{ duration: 0.45 }}
                className="pointer-events-none absolute h-32 w-32 rounded-full blur-2xl"
              />
            )}

          {/* Floating AgentX Robot + Free Roaming + Depth + Drag + Speech Bubble */}
          <motion.div
            layout={!prefersReducedMotion}
            onPointerDown={handleRobotPointerDown}
            style={{
              x: roaming.x,
              y: roaming.y,
              scale: roaming.depthScale,
              rotate: roaming.dragTilt,
            }}
            transition={{ type: 'spring', stiffness: 260, damping: 28 }}
            className={`pointer-events-auto relative flex flex-col items-center ${
              !isSplitStage ? 'touch-none cursor-grab active:cursor-grabbing' : ''
            }`}
          >
            {/* Subtle Chameleon / RGB bounce reflection around robot body */}
            <div
              className="pointer-events-none absolute top-1/2 left-1/2 h-44 w-44 -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl transition-all duration-1000"
              style={{
                opacity: chameleonSettings.enabled
                  ? 0.45 * chameleonSettings.glowIntensity
                  : 0.36,
                background: chameleonSettings.enabled
                  ? 'radial-gradient(circle, var(--ax-cham-eye) 0%, var(--ax-cham-accent) 55%, transparent 75%)'
                  : `radial-gradient(circle, rgba(251,146,60,0.32) 0%, rgba(${theme.accentRgb}, 0.36) 55%, transparent 75%)`,
              }}
            />

            <div className="relative flex h-40 w-40 items-center justify-center sm:h-48 sm:w-48 2xl:h-[235px] 2xl:w-[235px]">
              <CompanionRobot
                isDragging={roaming.isDragging}
                onHoverChange={setIsHoveringRobot}
              />
            </div>

            {/* Dual-Layer Realistic Floor Contact Shadow + Chameleon Illumination */}
            <div className="pointer-events-none relative -mt-2 flex items-center justify-center">
              <div
                className="h-3.5 w-28 rounded-full blur-sm sm:w-36"
                style={{
                  background:
                    'radial-gradient(ellipse at center, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.35) 60%, transparent 85%)',
                }}
              />
              <div
                className="absolute h-6 w-44 rounded-full blur-md transition-colors duration-1000 sm:w-52"
                style={{
                  opacity: chameleonSettings.enabled
                    ? 0.38 * chameleonSettings.glowIntensity
                    : 0.42,
                  background: chameleonSettings.enabled
                    ? 'radial-gradient(ellipse at center, var(--ax-cham-accent) 0%, transparent 75%)'
                    : 'radial-gradient(ellipse at center, rgba(0,0,0,0.42) 0%, transparent 75%)',
                }}
              />
            </div>

            {/* Live Voice Status + Enable/Stop Controls + Compact Diagnostics */}
            {!isSplitStage && (
              <div className="relative mt-2.5 flex flex-col items-center gap-1.5">
                <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-white/12 bg-black/70 px-3 py-1 text-[11px] font-medium text-slate-200 shadow-md backdrop-blur-md">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      voice.isRecognitionRunning &&
                      (voice.voicePhase === 'command_listening' ||
                        voice.voicePhase === 'followup_listening')
                        ? 'animate-pulse bg-blue-400'
                        : voice.voicePhase === 'processing'
                        ? 'animate-pulse bg-violet-400'
                        : voice.voicePhase === 'speaking'
                        ? 'animate-pulse bg-sky-400'
                        : voice.isRecognitionRunning &&
                          voice.voicePhase === 'wake_listening'
                        ? 'animate-pulse bg-cyan-400'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span>{voiceStatusLabel}</span>
                  {voice.handsFreeMode || voice.isRecognitionRunning ? (
                    <button
                      type="button"
                      onClick={voice.disableHandsFreeSession}
                      aria-label="Stop Listening"
                      title="Stop Listening"
                      className="ml-1 inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-medium text-rose-200 transition-colors hover:bg-rose-500/35"
                    >
                      <MicOff className="h-3 w-3" />
                      <span>Stop Listening</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={activateAgentXSession}
                      aria-label="Enable Hands-Free"
                      className="ml-1 inline-flex items-center gap-1 rounded-full border border-cyan-300/35 bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-semibold text-cyan-100 transition-colors hover:bg-cyan-500/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                    >
                      <Mic className="h-3 w-3 text-cyan-300" />
                      <span>Enable Hands-Free</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setVoiceDiagOpen((p) => !p)}
                    aria-label="Toggle voice diagnostics"
                    title="Voice diagnostics"
                    className={`rounded-full px-1.5 py-0.5 text-[9px] transition-colors ${
                      voiceDiagOpen
                        ? 'bg-white/20 text-white'
                        : 'bg-white/[0.06] text-slate-400 hover:text-white'
                    }`}
                  >
                    Diag
                  </button>
                </div>

                {voice.lastRecognitionError && !voice.isRecognitionRunning && (
                  <p className="max-w-md rounded-xl border border-amber-400/25 bg-black/75 px-3 py-1 text-[10px] text-amber-200 backdrop-blur-md">
                    {voice.voiceError ?? `Browser notice: ${voice.lastRecognitionError}`}
                  </p>
                )}

                {voiceDiagOpen && (
                  <div className="w-72 rounded-xl border border-white/12 bg-black/85 p-2.5 text-left text-[10px] text-slate-300 shadow-xl backdrop-blur-xl">
                    <div className="mb-1 flex items-center justify-between font-semibold text-white">
                      <span>Voice Diagnostics</span>
                      <span className="text-[9px] text-slate-400">
                        Session: {voice.handsFreeMode ? 'Active' : 'Standby'}
                      </span>
                    </div>
                    <div className="space-y-0.5 font-mono-tech text-[10px]">
                      <div className="truncate">
                        Engine: {voice.recognitionEngine}
                      </div>
                      <div className="truncate">
                        Active recognizer: {voice.activeRecognizer || 'Auto'}
                      </div>
                      <div className="truncate">
                        Recognizers:{' '}
                        {voice.availableRecognizers.length > 0
                          ? voice.availableRecognizers.join(', ')
                          : '—'}
                      </div>
                      <div>Saved hands-free: {autoListenOnOpen ? 'On' : 'Off'}</div>
                      <div>Mic permission: {voice.micPermission}</div>
                      <div>
                        Recognition running: {voice.isRecognitionRunning ? 'Yes' : 'No'}
                      </div>
                      <div>Recognition language: {speechLocale}</div>
                      <div className="truncate">
                        Last transcript: {voice.lastRecognizedPhrase || '—'}
                      </div>
                      <div className="truncate text-amber-200">
                        Last error: {voice.lastRecognitionError || 'None'}
                      </div>
                      <div className="truncate text-slate-400">
                        Last stop reason: {voice.lastStopReason || 'None'}
                      </div>
                      <div>
                        Speech synthesis:{' '}
                        {voice.isSpeaking
                          ? 'Speaking'
                          : !voice.speechSynthesisSupported
                          ? 'Unsupported'
                          : voice.isMuted
                          ? 'Muted'
                          : 'Ready'}
                      </div>
                      <div className="mt-1 border-t border-white/10 pt-1 text-cyan-200">
                        Desktop bridge: {commandDiagnostic.desktopBridgeAvailable ? 'Connected' : 'Browser only'}
                      </div>
                      <div className="truncate">
                        Cmd: {commandDiagnostic.recognizedTranscript}
                      </div>
                      <div className="truncate">
                        Intent: {commandDiagnostic.parsedIntent}
                      </div>
                      <div className="truncate">
                        Handler: {commandDiagnostic.selectedHandler}
                      </div>
                      <div className="truncate text-emerald-300">
                        Result: {commandDiagnostic.executionResult}
                      </div>
                      {commandDiagnostic.errorMessage && (
                        <div className="truncate text-rose-300">
                          Err: {commandDiagnostic.errorMessage}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Clean Speech Bubble Below Robot (Zero Overlap with Greeting or Antenna) */}
            <AnimatePresence>
              {latestBubble && !isSplitStage && (
                <motion.div
                  key={latestBubble}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.24 }}
                  className="mt-2 max-w-md rounded-2xl border border-white/12 bg-black/70 px-4 py-2 text-xs leading-relaxed text-slate-100 shadow-lg backdrop-blur-md"
                >
                  {latestBubble}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>

          {/* Immersive Plan My Day, Daily Assistant, Holographic Mission, Vision, Scam Guard, Smart Workspace, OR Media Center */}
          <AnimatePresence mode="wait">
            {isPlanMyDayOpen ? (
              <PlanMyDayWorkspace
                key="plan-my-day-ws"
                onClose={() => setPlanMyDayOpen(false)}
              />
            ) : dailyAssistantOpen ? (
              <DailyAssistantWorkspace key="daily-assistant-ws" />
            ) : mediLensOpen ? (
              <MediLensWorkspace key="medi-lens-ws" />
            ) : visionOpen ? (
              <AgentXVisionWorkspace key="vision-ws" />
            ) : scamGuardOpen ? (
              <ScamGuardWorkspace key="scam-guard-ws" />
            ) : showHolographicWorkspace ? (
              <HolographicWorkspace
                key="holo-mission-ws"
                onDismiss={() => setWorkspaceDismissed(true)}
              />
            ) : showSmartWorkspace ? (
              <SmartWorkspacePanel key="smart-ws" />
            ) : null}
          </AnimatePresence>

          {mediaPlayer.isOpen && !isPlanMyDayOpen && !showHolographicWorkspace && (
            <MediaCenterWorkspace />
          )}
        </div>
      </div>

      {/* === BOTTOM FLOATING CONVERSATIONAL DOCK === */}
      <div className="relative z-30 flex w-full shrink-0 flex-col items-center gap-2 px-4 pb-3 sm:pb-4">
        <TrySayingBar />
        <QuickActions />
        <CommandInputBar />
      </div>
    </div>
  );
};
