import { useCallback, useEffect, useRef, useState } from 'react';
import type { PreferredLanguage } from '../types/agentx';
import type { SpeechLocale } from '../types/commands';
import {
  getAvailableVoices,
  isSpeechSynthesisSupported,
  sanitizeSpeechText,
  selectBestVoice,
  splitSpeechChunks,
  subscribeVoicesChanged,
  type VoiceOptionInfo,
} from '../services/voiceManager';
import {
  getWakeResponseByLanguage,
  matchWakePhrase,
} from '../services/wakeVoiceHelper';

export type VoiceAssistantPhase =
  | 'idle'
  | 'wake_listening'
  | 'command_listening'
  | 'processing'
  | 'speaking'
  | 'followup_listening';

export type MicPermissionState =
  | 'granted'
  | 'prompt'
  | 'denied'
  | 'unsupported'
  | 'unknown';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike extends Event {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex: number;
}

interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
}

interface SpeechRecognitionLike extends EventTarget {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onstart: (() => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const FOLLOWUP_WINDOW_MS = 15000;
const MAX_CONSECUTIVE_ERRORS = 5;

export interface UseVoiceCommunicationOptions {
  speechLocale?: SpeechLocale;
  preferredLanguage?: PreferredLanguage;
  preferredVoiceURI?: string;
  voiceByLocale?: Partial<Record<SpeechLocale, string>>;
  speechRate?: number;
  speechPitch?: number;
  speechVolume?: number;
  slowerSpeech?: boolean;
  onFinalTranscript?: (transcript: string) => void;
  onListeningChange?: (listening: boolean) => void;
  onSpeakingChange?: (speaking: boolean) => void;
  onWakeDetected?: () => void;
  onVoiceError?: (message: string) => void;
}

export function useVoiceCommunication(options: UseVoiceCommunicationOptions = {}) {
  const {
    speechLocale = 'en-IN',
    preferredLanguage = 'en',
    preferredVoiceURI = '',
    voiceByLocale,
    speechRate = 1.02,
    speechPitch = 1.04,
    speechVolume = 1,
    slowerSpeech = false,
    onFinalTranscript,
    onListeningChange,
    onSpeakingChange,
    onWakeDetected,
    onVoiceError,
  } = options;

  const isElectronNativeVoice =
    typeof window !== 'undefined' && Boolean(window.agentxDesktop?.isElectron);
  const speechRecognitionSupported =
    isElectronNativeVoice || Boolean(getSpeechRecognitionCtor());
  const speechSynthesisSupported = isSpeechSynthesisSupported();

  const [availableVoices, setAvailableVoices] = useState<VoiceOptionInfo[]>(() =>
    getAvailableVoices()
  );

  const [isListening, setIsListening] = useState(false);
  const [isRecognitionRunning, setIsRecognitionRunning] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [handsFreeMode, setHandsFreeMode] = useState(false);
  const [voicePhase, setVoicePhaseState] = useState<VoiceAssistantPhase>('idle');
  const [micPermission, setMicPermission] = useState<MicPermissionState>(
    speechRecognitionSupported ? 'unknown' : 'unsupported'
  );
  const [needsActivation, setNeedsActivation] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [lastRecognizedPhrase, setLastRecognizedPhrase] = useState('');
  const [lastRecognitionError, setLastRecognitionError] = useState<string | null>(null);
  const [lastStopReason, setLastStopReason] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [availableRecognizers, setAvailableRecognizers] = useState<string[]>([]);
  const [activeRecognizer, setActiveRecognizer] = useState<string | null>(null);
  const recognitionEngine = isElectronNativeVoice
    ? 'Windows System.Speech.Recognition'
    : getSpeechRecognitionCtor()
    ? 'Web Speech API'
    : 'Unsupported';
  const [lastSpokenText, setLastSpokenText] = useState<string>('');
  const [speechBoundaryTick, setSpeechBoundaryTick] = useState(0);
  const speechGenerationRef = useRef(0);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const handsFreeRef = useRef(handsFreeMode);
  const phaseRef = useRef<VoiceAssistantPhase>(voicePhase);
  const isMutedRef = useRef(isMuted);
  const isSpeakingRef = useRef(isSpeaking);
  const isRecognitionRunningRef = useRef(false);
  const userDisabledRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const localeRef = useRef(speechLocale);
  const languageRef = useRef(preferredLanguage);
  const restartTimerRef = useRef<number | null>(null);
  const followupTimerRef = useRef<number | null>(null);
  const postSpeakTargetPhaseRef = useRef<VoiceAssistantPhase | null>(null);
  const speakRef = useRef<(text: string, nextPhase?: VoiceAssistantPhase) => void>(
    () => {}
  );
  const startListeningRef = useRef<
    (targetPhase?: VoiceAssistantPhase, options?: { continuous?: boolean }) => void
  >(() => {});

  const callbacksRef = useRef({
    onFinalTranscript,
    onListeningChange,
    onSpeakingChange,
    onWakeDetected,
    onVoiceError,
  });

  const setVoicePhase = useCallback((next: VoiceAssistantPhase) => {
    phaseRef.current = next;
    setVoicePhaseState(next);
    const activeListening =
      isRecognitionRunningRef.current &&
      (next === 'command_listening' || next === 'followup_listening');
    callbacksRef.current.onListeningChange?.(activeListening);
  }, []);

  useEffect(() => {
    handsFreeRef.current = handsFreeMode;
  }, [handsFreeMode]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isSpeakingRef.current = isSpeaking;
  }, [isSpeaking]);

  useEffect(() => {
    localeRef.current = speechLocale;
    languageRef.current = preferredLanguage;
  }, [speechLocale, preferredLanguage]);

  useEffect(() => {
    return subscribeVoicesChanged(() => {
      setAvailableVoices(getAvailableVoices());
    });
  }, []);

  useEffect(() => {
    callbacksRef.current = {
      onFinalTranscript,
      onListeningChange,
      onSpeakingChange,
      onWakeDetected,
      onVoiceError,
    };
  }, [
    onFinalTranscript,
    onListeningChange,
    onSpeakingChange,
    onWakeDetected,
    onVoiceError,
  ]);

  // Track microphone permission & Electron native speech recognition bridge
  useEffect(() => {
    if (isElectronNativeVoice && window.agentxDesktop) {
      let cancelled = false;
      void window.agentxDesktop.getVoiceDiagnostics?.().then((diag) => {
        if (cancelled || !diag) return;
        if (diag.installedRecognizers) setAvailableRecognizers(diag.installedRecognizers);
        if (diag.activeRecognizer !== undefined) setActiveRecognizer(diag.activeRecognizer);
        if (diag.lastError) setLastRecognitionError(diag.lastError);
        if (diag.status === 'LISTENING') {
          isRecognitionRunningRef.current = true;
          setIsRecognitionRunning(true);
          setIsListening(true);
          setMicPermission('granted');
        }
      });

      const unsubInfo = window.agentxDesktop.onBackgroundVoiceInfo?.((info) => {
        if (info.installedRecognizers) setAvailableRecognizers(info.installedRecognizers);
        if (info.activeRecognizer !== undefined) setActiveRecognizer(info.activeRecognizer);
      });

      const unsubStatus = window.agentxDesktop.onBackgroundVoiceStatus((st) => {
        if (st === 'LISTENING') {
          isRecognitionRunningRef.current = true;
          consecutiveErrorsRef.current = 0;
          setIsRecognitionRunning(true);
          setIsListening(true);
          setNeedsActivation(false);
          setLastRecognitionError(null);
          setVoiceError(null);
          setMicPermission('granted');
          if (phaseRef.current === 'idle') {
            setVoicePhase('command_listening');
          } else if (
            phaseRef.current === 'command_listening' ||
            phaseRef.current === 'followup_listening'
          ) {
            callbacksRef.current.onListeningChange?.(true);
          }
        } else if (st === 'STOPPED' || st === 'ERROR') {
          isRecognitionRunningRef.current = false;
          setIsRecognitionRunning(false);
          setIsListening(false);
          callbacksRef.current.onListeningChange?.(false);
          if (st === 'STOPPED') {
            setLastStopReason((prev) => prev ?? 'Windows speech engine stopped');
            if (
              !isSpeakingRef.current &&
              !handsFreeRef.current &&
              phaseRef.current !== 'processing'
            ) {
              setVoicePhase('idle');
            }
          }
        }
      });

      const unsubError = window.agentxDesktop.onBackgroundVoiceError((errText) => {
        isRecognitionRunningRef.current = false;
        setIsRecognitionRunning(false);
        setIsListening(false);
        setLastRecognitionError(errText);
        setVoiceError(errText);
        setLastStopReason(`Windows speech error: ${errText}`);
        if (
          errText.toLowerCase().includes('permission') ||
          errText.toLowerCase().includes('denied')
        ) {
          setMicPermission('denied');
        }
        callbacksRef.current.onVoiceError?.(errText);
      });

      const unsubTranscript = window.agentxDesktop.onBackgroundVoiceTranscript((text) => {
        if (isSpeakingRef.current) return;
        const clean = text.trim();
        if (!clean) return;
        setInterimTranscript('');
        setLastRecognizedPhrase(clean);

        if (phaseRef.current === 'wake_listening') {
          const wake = matchWakePhrase(clean);
          if (!wake.matched) return;
          callbacksRef.current.onWakeDetected?.();
          if (wake.remainder) {
            if (followupTimerRef.current !== null) {
              window.clearTimeout(followupTimerRef.current);
              followupTimerRef.current = null;
            }
            setVoicePhase('processing');
            callbacksRef.current.onFinalTranscript?.(wake.remainder);
            return;
          }
          const greeting = getWakeResponseByLanguage(
            languageRef.current,
            localeRef.current
          );
          speakRef.current(greeting, 'command_listening');
          return;
        }

        if (followupTimerRef.current !== null) {
          window.clearTimeout(followupTimerRef.current);
          followupTimerRef.current = null;
        }
        setVoicePhase('processing');
        callbacksRef.current.onFinalTranscript?.(clean);
      });

      return () => {
        cancelled = true;
        unsubInfo?.();
        unsubStatus();
        unsubError();
        unsubTranscript();
      };
    }

    if (!speechRecognitionSupported) {
      return;
    }
    let permStatus: PermissionStatus | null = null;
    let cancelled = false;

    const checkPermission = async () => {
      try {
        if (!navigator.permissions?.query) return;
        const status = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (cancelled) return;
        permStatus = status;
        setMicPermission(status.state as MicPermissionState);
        status.onchange = () => {
          setMicPermission(status.state as MicPermissionState);
        };
      } catch {
        if (!cancelled) setMicPermission('unknown');
      }
    };

    void checkPermission();
    return () => {
      cancelled = true;
      if (permStatus) {
        permStatus.onchange = null;
      }
    };
  }, [isElectronNativeVoice, setVoicePhase, speechRecognitionSupported]);

  const clearVoiceTimers = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (followupTimerRef.current !== null) {
      window.clearTimeout(followupTimerRef.current);
      followupTimerRef.current = null;
    }
  }, []);

  const stopListening = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (isElectronNativeVoice) {
      void window.agentxDesktop?.stopBackgroundVoice();
      isRecognitionRunningRef.current = false;
      setIsRecognitionRunning(false);
      setIsListening(false);
      setInterimTranscript('');
      callbacksRef.current.onListeningChange?.(false);
      return;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.abort();
      } catch {
        // Ignore stop errors if already stopped
      }
      recognitionRef.current = null;
    }
    isRecognitionRunningRef.current = false;
    setIsRecognitionRunning(false);
    setIsListening(false);
    setInterimTranscript('');
    callbacksRef.current.onListeningChange?.(false);
  }, [isElectronNativeVoice]);

  const startFollowupTimeout = useCallback(() => {
    if (followupTimerRef.current !== null) {
      window.clearTimeout(followupTimerRef.current);
    }
    followupTimerRef.current = window.setTimeout(() => {
      if (handsFreeRef.current && phaseRef.current === 'followup_listening') {
        setVoicePhase('wake_listening');
      }
    }, FOLLOWUP_WINDOW_MS);
  }, [setVoicePhase]);

  const startListening = useCallback(
    (targetPhase?: VoiceAssistantPhase, opts?: { continuous?: boolean }) => {
      // Prevent starting recognition while robot is speaking (avoid self-recognition)
      if (isSpeakingRef.current) {
        return;
      }

      const nextPhase =
        targetPhase ?? (phaseRef.current === 'idle' ? 'command_listening' : phaseRef.current);
      setVoicePhase(nextPhase);

      if (isElectronNativeVoice && window.agentxDesktop) {
        setVoiceError(null);
        setLastRecognitionError(null);
        void window.agentxDesktop.startBackgroundVoice().then((res) => {
          if (!res.ok) {
            const msg = res.error || 'Windows Speech Recognition could not be started.';
            setLastRecognitionError(msg);
            setVoiceError(msg);
            setVoicePhase('idle');
            callbacksRef.current.onVoiceError?.(msg);
          } else {
            isRecognitionRunningRef.current = true;
            setIsRecognitionRunning(true);
            setIsListening(true);
            setMicPermission('granted');
          }
        });
        return;
      }

      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        const msg =
          'Web Speech API (SpeechRecognition) is not supported in this browser. Use text input below.';
        setMicPermission('unsupported');
        setLastRecognitionError('SpeechRecognition unsupported');
        setVoiceError(msg);
        callbacksRef.current.onVoiceError?.(msg);
        setVoicePhase('idle');
        return;
      }

      setVoiceError(null);

      // Prevent duplicate recognition instances
      if (recognitionRef.current) {
        stopListening();
      }

      try {
        const recognition = new Ctor();
        recognition.continuous = opts?.continuous ?? handsFreeRef.current;
        recognition.interimResults = true;
        recognition.lang = localeRef.current;

        recognition.onstart = () => {
          isRecognitionRunningRef.current = true;
          consecutiveErrorsRef.current = 0;
          setIsRecognitionRunning(true);
          setIsListening(true);
          setNeedsActivation(false);
          setLastRecognitionError(null);
          setMicPermission((prev) => (prev === 'unknown' || prev === 'prompt' ? 'granted' : prev));
          if (
            phaseRef.current === 'command_listening' ||
            phaseRef.current === 'followup_listening'
          ) {
            callbacksRef.current.onListeningChange?.(true);
          }
        };

        recognition.onresult = (event) => {
          // Ignore any microphone input while companion is speaking
          if (isSpeakingRef.current) return;

          let interim = '';
          let finalText = '';

          for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const result = event.results[i];
            const text = result[0]?.transcript ?? '';
            if (result.isFinal) {
              finalText += text;
            } else {
              interim += text;
            }
          }

          if (phaseRef.current !== 'wake_listening') {
            setInterimTranscript(interim.trim());
          }

          // Never execute actions from interim transcripts — only final transcripts
          const finalClean = finalText.trim();
          if (!finalClean) return;

          setInterimTranscript('');
          setLastRecognizedPhrase(finalClean);

          if (phaseRef.current === 'wake_listening') {
            const wake = matchWakePhrase(finalClean);
            if (!wake.matched) {
              return;
            }
            callbacksRef.current.onWakeDetected?.();

            if (wake.remainder) {
              if (followupTimerRef.current !== null) {
                window.clearTimeout(followupTimerRef.current);
                followupTimerRef.current = null;
              }
              setVoicePhase('processing');
              callbacksRef.current.onFinalTranscript?.(wake.remainder);
              return;
            }

            // Wake phrase only -> speak natural greeting, then auto-listen for command
            const greeting = getWakeResponseByLanguage(
              languageRef.current,
              localeRef.current
            );
            speakRef.current(greeting, 'command_listening');
            return;
          }

          if (followupTimerRef.current !== null) {
            window.clearTimeout(followupTimerRef.current);
            followupTimerRef.current = null;
          }
          setVoicePhase('processing');
          callbacksRef.current.onFinalTranscript?.(finalClean);
        };

        recognition.onerror = (event) => {
          isRecognitionRunningRef.current = false;
          setIsRecognitionRunning(false);
          setIsListening(false);
          setLastRecognitionError(event.error);

          if (
            event.error === 'not-allowed' ||
            event.error === 'service-not-allowed'
          ) {
            const msg = `Browser blocked microphone access (${event.error}). Allow mic permission and click Enable Hands-Free.`;
            setMicPermission('denied');
            setLastStopReason(`Permission denied (${event.error})`);
            setVoiceError(msg);
            setNeedsActivation(true);
            handsFreeRef.current = false;
            setHandsFreeMode(false);
            clearVoiceTimers();
            setVoicePhase('idle');
            callbacksRef.current.onVoiceError?.(msg);
            return;
          }

          consecutiveErrorsRef.current += 1;

          if (event.error !== 'aborted' && event.error !== 'no-speech') {
            const msg = `Recognition error: ${event.error}`;
            setVoiceError(msg);
            callbacksRef.current.onVoiceError?.(msg);
          }
        };

        recognition.onend = () => {
          recognitionRef.current = null;
          isRecognitionRunningRef.current = false;
          setIsRecognitionRunning(false);
          setIsListening(false);
          setInterimTranscript('');
          callbacksRef.current.onListeningChange?.(false);

          const activePhase = phaseRef.current;
          setLastStopReason((prev) => prev ?? `Recognition ended (${activePhase})`);
          const shouldContinue =
            handsFreeRef.current &&
            !userDisabledRef.current &&
            !isSpeakingRef.current &&
            (activePhase === 'wake_listening' ||
              activePhase === 'command_listening' ||
              activePhase === 'followup_listening');

          if (shouldContinue) {
            if (consecutiveErrorsRef.current >= MAX_CONSECUTIVE_ERRORS) {
              const msg =
                'Hands-free recognition paused after repeated interruptions. Click Enable Hands-Free to resume.';
              setLastRecognitionError('Max restart attempts reached');
              setLastStopReason('Max restart attempts reached');
              setVoiceError(msg);
              setNeedsActivation(true);
              handsFreeRef.current = false;
              setHandsFreeMode(false);
              setVoicePhase('idle');
              return;
            }

            const restartDelay =
              consecutiveErrorsRef.current > 0
                ? Math.min(2000, 450 * consecutiveErrorsRef.current)
                : 350;

            restartTimerRef.current = window.setTimeout(() => {
              if (
                handsFreeRef.current &&
                !userDisabledRef.current &&
                !isSpeakingRef.current
              ) {
                startListeningRef.current(phaseRef.current, { continuous: true });
              }
            }, restartDelay);
          } else if (
            !handsFreeRef.current &&
            activePhase !== 'processing' &&
            activePhase !== 'speaking'
          ) {
            setVoicePhase('idle');
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
      } catch (err) {
        const errMsg =
          err instanceof Error ? err.message : 'Browser blocked automatic recognition start';
        isRecognitionRunningRef.current = false;
        setIsRecognitionRunning(false);
        setIsListening(false);
        setLastRecognitionError(errMsg);
        setVoiceError(`Browser restricted automatic mic start (${errMsg}). Click Enable Hands-Free.`);
        setNeedsActivation(true);
        setVoicePhase('idle');
      }
    },
    [clearVoiceTimers, isElectronNativeVoice, setVoicePhase, stopListening]
  );

  // Manual push-to-talk (separate from persistent hands-free mode)
  const toggleListening = useCallback(() => {
    if (isRecognitionRunningRef.current || isListening) {
      setLastStopReason('Manual toggle off');
      stopListening();
      if (handsFreeRef.current && !userDisabledRef.current) {
        // Return to standby if hands-free is still enabled, or idle if manual
        setVoicePhase('wake_listening');
        startListening('wake_listening', { continuous: true });
      } else {
        setVoicePhase('idle');
      }
    } else {
      startListening('command_listening', { continuous: false });
    }
  }, [isListening, setVoicePhase, startListening, stopListening]);

  const stopSpeaking = useCallback(() => {
    speechGenerationRef.current += 1;
    if (speechSynthesisSupported) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    callbacksRef.current.onSpeakingChange?.(false);
    if (handsFreeRef.current && !userDisabledRef.current) {
      startListening('wake_listening', { continuous: true });
    } else {
      setVoicePhase('idle');
    }
  }, [setVoicePhase, speechSynthesisSupported, startListening]);

  const speak = useCallback(
    (
      text: string,
      nextPhase?: VoiceAssistantPhase,
      onBlocked?: () => void,
      speakOptions?: { allowRemote?: boolean; localeOverride?: SpeechLocale }
    ) => {
      const clean = sanitizeSpeechText(text);
      if (!clean) return;
      setLastSpokenText(clean);

      const resolvedNextPhase: VoiceAssistantPhase =
        nextPhase ?? (handsFreeRef.current ? 'followup_listening' : 'idle');
      postSpeakTargetPhaseRef.current = resolvedNextPhase;

      if (!speechSynthesisSupported || isMutedRef.current) {
        if (handsFreeRef.current && !userDisabledRef.current) {
          window.setTimeout(() => {
            if (!handsFreeRef.current || userDisabledRef.current) return;
            if (resolvedNextPhase === 'followup_listening') {
              startFollowupTimeout();
            }
            startListening(resolvedNextPhase, { continuous: true });
          }, 300);
        } else {
          setVoicePhase('idle');
        }
        return;
      }

      // Suspend browser recognition before speaking so robot cannot recognize its own voice
      if (!isElectronNativeVoice && recognitionRef.current) {
        setLastStopReason('Suspended during speech synthesis');
        stopListening();
      }

      const gen = ++speechGenerationRef.current;
      window.speechSynthesis.cancel();

      const activeLocale = speakOptions?.localeOverride ?? localeRef.current;
      const localePrefUri = voiceByLocale?.[activeLocale] || preferredVoiceURI;
      const matchedVoice = selectBestVoice(activeLocale, localePrefUri, {
        allowRemote: speakOptions?.allowRemote ?? true,
      });

      const chunks = splitSpeechChunks(clean);
      if (chunks.length === 0) return;

      let started = false;
      const autoplayGuard = window.setTimeout(() => {
        if (!started && onBlocked && gen === speechGenerationRef.current) {
          window.speechSynthesis.cancel();
          onBlocked();
        }
      }, 550);

      const finishAllChunks = () => {
        if (gen !== speechGenerationRef.current) return;
        window.clearTimeout(autoplayGuard);
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        callbacksRef.current.onSpeakingChange?.(false);

        const target = postSpeakTargetPhaseRef.current ?? 'followup_listening';
        postSpeakTargetPhaseRef.current = null;

        if (handsFreeRef.current && !userDisabledRef.current) {
          window.setTimeout(() => {
            if (
              handsFreeRef.current &&
              !userDisabledRef.current &&
              !isSpeakingRef.current
            ) {
              if (target === 'followup_listening') {
                startFollowupTimeout();
              }
              if (isElectronNativeVoice && isRecognitionRunningRef.current) {
                setVoicePhase(target);
              } else {
                startListening(target, { continuous: true });
              }
            }
          }, 350);
        } else {
          setVoicePhase('idle');
        }
      };

      const speakChunkAt = (idx: number) => {
        if (gen !== speechGenerationRef.current) return;
        if (idx >= chunks.length) {
          finishAllChunks();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[idx]);
        utterance.lang = activeLocale;
        utterance.rate = slowerSpeech ? Math.min(speechRate, 0.82) : speechRate;
        utterance.pitch = speechPitch;
        utterance.volume = Math.max(0, Math.min(1, speechVolume));
        if (matchedVoice) {
          utterance.voice = matchedVoice;
        }

        utterance.onstart = () => {
          if (gen !== speechGenerationRef.current) return;
          if (!started) {
            started = true;
            window.clearTimeout(autoplayGuard);
            isSpeakingRef.current = true;
            setIsSpeaking(true);
            setVoicePhase('speaking');
            callbacksRef.current.onSpeakingChange?.(true);
          }
        };

        utterance.onboundary = () => {
          if (gen === speechGenerationRef.current) {
            setSpeechBoundaryTick((t) => (t + 1) % 1000);
          }
        };

        utterance.onend = () => {
          if (gen !== speechGenerationRef.current) return;
          if (idx + 1 < chunks.length) {
            // Natural short pause between sentences
            window.setTimeout(() => speakChunkAt(idx + 1), 170);
          } else {
            finishAllChunks();
          }
        };

        utterance.onerror = () => {
          if (gen !== speechGenerationRef.current) return;
          window.clearTimeout(autoplayGuard);
          isSpeakingRef.current = false;
          setIsSpeaking(false);
          callbacksRef.current.onSpeakingChange?.(false);
          if (!started && onBlocked) {
            onBlocked();
          } else if (handsFreeRef.current && !userDisabledRef.current) {
            startListening('wake_listening', { continuous: true });
          } else {
            setVoicePhase('idle');
          }
        };

        window.speechSynthesis.speak(utterance);
      };

      speakChunkAt(0);
    },
    [
      isElectronNativeVoice,
      preferredVoiceURI,
      voiceByLocale,
      setVoicePhase,
      slowerSpeech,
      speechPitch,
      speechRate,
      speechVolume,
      speechSynthesisSupported,
      startFollowupTimeout,
      startListening,
      stopListening,
    ]
  );

  useEffect(() => {
    speakRef.current = (txt, nextPhase) => speak(txt, nextPhase);
    startListeningRef.current = (targetPhase, opts) =>
      startListening(targetPhase, opts);
  }, [speak, startListening]);

  const enableHandsFreeSession = useCallback(
    (greetingText?: string) => {
      userDisabledRef.current = false;
      consecutiveErrorsRef.current = 0;
      handsFreeRef.current = true;
      setHandsFreeMode(true);
      setNeedsActivation(false);
      setVoiceError(null);
      setLastRecognitionError(null);
      setLastStopReason(null);
      clearVoiceTimers();

      if (greetingText) {
        speak(greetingText, 'wake_listening');
      } else {
        startListening('wake_listening', { continuous: true });
      }
    },
    [clearVoiceTimers, speak, startListening]
  );

  const disableHandsFreeSession = useCallback(() => {
    userDisabledRef.current = true;
    handsFreeRef.current = false;
    setHandsFreeMode(false);
    setLastStopReason('User clicked Stop Listening');
    clearVoiceTimers();
    stopListening();
    if (speechSynthesisSupported) {
      window.speechSynthesis.cancel();
    }
    isSpeakingRef.current = false;
    setIsSpeaking(false);
    setVoicePhase('idle');
  }, [clearVoiceTimers, setVoicePhase, speechSynthesisSupported, stopListening]);

  const repeatLastResponse = useCallback(() => {
    if (lastSpokenText) {
      speak(lastSpokenText);
    }
  }, [lastSpokenText, speak]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => {
      const next = !prev;
      if (next && speechSynthesisSupported) {
        window.speechSynthesis.cancel();
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        callbacksRef.current.onSpeakingChange?.(false);
      }
      return next;
    });
  }, [speechSynthesisSupported]);

  const toggleHandsFree = useCallback(() => {
    if (handsFreeRef.current) {
      disableHandsFreeSession();
    } else {
      enableHandsFreeSession();
    }
  }, [disableHandsFreeSession, enableHandsFreeSession]);

  // Clean up speech & recognition on unmount
  useEffect(() => {
    return () => {
      clearVoiceTimers();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.onstart = null;
          recognitionRef.current.onend = null;
          recognitionRef.current.onerror = null;
          recognitionRef.current.onresult = null;
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
      }
      if (speechSynthesisSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [clearVoiceTimers, speechSynthesisSupported]);

  return {
    isListening,
    isRecognitionRunning,
    isSpeaking,
    isMuted,
    handsFreeMode,
    voicePhase,
    setVoicePhase,
    micPermission,
    needsActivation,
    setNeedsActivation,
    interimTranscript,
    lastRecognizedPhrase,
    lastRecognitionError,
    lastStopReason,
    voiceError,
    recognitionEngine,
    availableRecognizers,
    activeRecognizer,
    lastSpokenText,
    speechBoundaryTick,
    availableVoices,
    speechRecognitionSupported,
    speechSynthesisSupported,
    startListening,
    stopListening,
    toggleListening,
    enableHandsFreeSession,
    disableHandsFreeSession,
    speak,
    repeatLastResponse,
    stopSpeaking,
    toggleMute,
    toggleHandsFree,
  };
}
