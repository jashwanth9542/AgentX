import { matchWakePhrase } from './commandParser.js';

export function createExtensionVoiceController(callbacks) {
  const SpeechCtor =
    window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const speechSupported = Boolean(SpeechCtor);
  const ttsSupported = 'speechSynthesis' in window;

  let recognition = null;
  let handsFree = false;
  let directMode = false;
  let isRunning = false;
  let isSpeaking = false;
  let userStopped = false;
  let phase = 'idle'; // 'idle' | 'wake_listening' | 'command_listening' | 'followup_listening' | 'speaking'
  let locale = 'en-IN';
  let restartTimer = null;
  let followupTimer = null;
  let consecutiveErrors = 0;

  const diag = {
    permissionStatus: speechSupported ? 'unknown' : 'unsupported',
    isRunning: false,
    audioDetected: false,
    interimTranscript: '',
    finalTranscript: '',
    wakeDetected: 'No',
    parsedCommand: '—',
    lastError: 'None',
    stopReason: 'None',
  };

  function emitDiag() {
    callbacks.onDiagnostic?.({ ...diag });
  }

  function clearTimers() {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (followupTimer) {
      clearTimeout(followupTimer);
      followupTimer = null;
    }
  }

  function emitState() {
    diag.isRunning = isRunning;
    callbacks.onStateChange({
      handsFree,
      directMode,
      isRunning,
      isSpeaking,
      phase,
      speechSupported,
    });
    emitDiag();
  }

  function stopRecognition(reason) {
    if (restartTimer) {
      clearTimeout(restartTimer);
      restartTimer = null;
    }
    if (reason) {
      diag.stopReason = reason;
    }
    if (recognition) {
      try {
        recognition.onstart = null;
        recognition.onaudiostart = null;
        recognition.onsoundstart = null;
        recognition.onspeechstart = null;
        recognition.onresult = null;
        recognition.onerror = null;
        recognition.onend = null;
        recognition.abort();
      } catch {
        // ignore
      }
      recognition = null;
    }
    isRunning = false;
    emitState();
  }

  function startFollowupTimer() {
    if (followupTimer) clearTimeout(followupTimer);
    followupTimer = setTimeout(() => {
      if (handsFree && phase === 'followup_listening' && !directMode) {
        phase = 'wake_listening';
        emitState();
      }
    }, 15000);
  }

  function startRecognition(targetPhase = directMode ? 'command_listening' : 'wake_listening') {
    if (!SpeechCtor) {
      diag.permissionStatus = 'unsupported';
      diag.lastError = 'SpeechRecognition unsupported';
      emitDiag();
      callbacks.onError('Speech recognition is not supported in this browser.');
      return;
    }
    if (isSpeaking) return;

    phase = targetPhase;
    stopRecognition();

    try {
      const rec = new SpeechCtor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = locale;

      rec.onstart = () => {
        isRunning = true;
        consecutiveErrors = 0;
        diag.lastError = 'None';
        diag.stopReason = 'None';
        if (diag.permissionStatus === 'unknown' || diag.permissionStatus === 'prompt') {
          diag.permissionStatus = 'granted';
        }
        emitState();
      };

      rec.onaudiostart = () => {
        diag.audioDetected = true;
        emitDiag();
      };

      rec.onsoundstart = () => {
        diag.audioDetected = true;
        emitDiag();
      };

      rec.onspeechstart = () => {
        diag.audioDetected = true;
        emitDiag();
      };

      rec.onresult = (event) => {
        if (isSpeaking) return;

        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const text = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalText += text;
          } else {
            interim += text;
          }
        }

        // Always update diagnostic transcripts BEFORE wake-word filtering
        if (interim.trim()) {
          diag.interimTranscript = interim.trim();
          emitDiag();
        }

        const clean = finalText.trim();
        if (!clean) return;

        diag.interimTranscript = '';
        diag.finalTranscript = clean;
        emitDiag();

        // Direct Voice Mode: bypass wake-word gating and execute via same Run path
        if (directMode) {
          diag.wakeDetected = 'Bypassed (Direct Mode)';
          emitDiag();
          callbacks.onTranscript(clean);
          return;
        }

        if (phase === 'wake_listening') {
          const wake = matchWakePhrase(clean);
          if (!wake.matched) {
            diag.wakeDetected = `No ("${clean}")`;
            diag.parsedCommand = 'Ignored (standby wake mode)';
            emitDiag();
            return;
          }
          diag.wakeDetected = wake.isStandalone ? 'Yes (standalone)' : 'Yes (with command)';
          emitDiag();
          callbacks.onWakeDetected();

          if (wake.remainder) {
            callbacks.onTranscript(wake.remainder);
          } else {
            diag.parsedCommand = 'STANDALONE_WAKE';
            emitDiag();
            speak('Yes Mava, tell me.', 'command_listening');
          }
          return;
        }

        if (followupTimer) {
          clearTimeout(followupTimer);
          followupTimer = null;
        }
        callbacks.onTranscript(clean);
      };

      rec.onerror = (event) => {
        isRunning = false;
        diag.lastError = event.error;
        diag.stopReason = `Error: ${event.error}`;
        emitState();

        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          diag.permissionStatus = 'denied';
          userStopped = true;
          handsFree = false;
          phase = 'idle';
          clearTimers();
          callbacks.onPermissionNeeded?.();
          emitState();
          return;
        }
        if (event.error === 'audio-capture') {
          userStopped = true;
          handsFree = false;
          phase = 'idle';
          clearTimers();
          callbacks.onError('No microphone found or microphone is in use by another app.');
          emitState();
          return;
        }
        if (event.error !== 'aborted') {
          consecutiveErrors += 1;
          if (event.error !== 'no-speech') {
            callbacks.onError(`Speech recognition error: ${event.error}`);
          }
        }
      };

      rec.onend = () => {
        recognition = null;
        isRunning = false;
        if (diag.stopReason === 'None') {
          diag.stopReason = `Ended (${phase})`;
        }
        emitState();

        if (
          handsFree &&
          !userStopped &&
          !isSpeaking &&
          consecutiveErrors < 5 &&
          (phase === 'wake_listening' ||
            phase === 'command_listening' ||
            phase === 'followup_listening')
        ) {
          restartTimer = setTimeout(() => {
            if (handsFree && !userStopped && !isSpeaking) {
              startRecognition(directMode ? 'command_listening' : phase);
            }
          }, 350);
        } else if (consecutiveErrors >= 5) {
          handsFree = false;
          phase = 'idle';
          diag.stopReason = 'Max restart attempts reached';
          callbacks.onError('Voice stopped after repeated errors. Click Enable to retry.');
          emitState();
        }
      };

      recognition = rec;
      rec.start();
    } catch (err) {
      isRunning = false;
      phase = 'idle';
      diag.lastError = err?.message || 'start() failed';
      diag.stopReason = 'Exception on recognition.start()';
      callbacks.onError('Unable to start microphone. Check browser permissions.');
      emitState();
    }
  }

  function speak(
    text,
    nextPhase = directMode ? 'command_listening' : 'followup_listening'
  ) {
    const clean = String(text || '').trim();
    if (!clean) return;

    if (!ttsSupported) {
      if (handsFree && !userStopped) {
        if (nextPhase === 'followup_listening' && !directMode) startFollowupTimer();
        startRecognition(nextPhase);
      }
      return;
    }

    stopRecognition('Suspended during speech synthesis');
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(clean);
    utt.lang = locale;
    utt.rate = 0.98;
    utt.pitch = 1.02;

    utt.onstart = () => {
      isSpeaking = true;
      phase = 'speaking';
      emitState();
    };

    utt.onend = () => {
      isSpeaking = false;
      if (handsFree && !userStopped) {
        setTimeout(() => {
          if (handsFree && !userStopped && !isSpeaking) {
            const target = directMode ? 'command_listening' : nextPhase;
            if (target === 'followup_listening') startFollowupTimer();
            startRecognition(target);
          }
        }, 350);
      } else {
        phase = 'idle';
        emitState();
      }
    };

    utt.onerror = () => {
      isSpeaking = false;
      if (handsFree && !userStopped) {
        startRecognition(directMode ? 'command_listening' : 'wake_listening');
      } else {
        phase = 'idle';
        emitState();
      }
    };

    window.speechSynthesis.speak(utt);
  }

  async function checkMicPermission() {
    if (!speechSupported) {
      diag.permissionStatus = 'unsupported';
      emitDiag();
      return 'unsupported';
    }
    try {
      if (!navigator.permissions?.query) return 'unknown';
      const status = await navigator.permissions.query({ name: 'microphone' });
      diag.permissionStatus = status.state;
      emitDiag();
      return status.state;
    } catch {
      return 'unknown';
    }
  }

  return {
    speechSupported,
    checkMicPermission,
    setLocale(nextLocale) {
      locale = nextLocale;
    },
    setDirectMode(enabled) {
      directMode = Boolean(enabled);
      if (handsFree && !userStopped && !isSpeaking) {
        startRecognition(directMode ? 'command_listening' : 'wake_listening');
      } else {
        emitState();
      }
    },
    reportParsedCommand(summary) {
      diag.parsedCommand = summary;
      emitDiag();
    },
    enableHandsFree() {
      userStopped = false;
      handsFree = true;
      consecutiveErrors = 0;
      clearTimers();
      startRecognition(directMode ? 'command_listening' : 'wake_listening');
    },
    disableHandsFree() {
      userStopped = true;
      handsFree = false;
      clearTimers();
      stopRecognition('User clicked Stop Listening');
      if (ttsSupported) window.speechSynthesis.cancel();
      isSpeaking = false;
      phase = 'idle';
      emitState();
    },
    speak,
  };
}
