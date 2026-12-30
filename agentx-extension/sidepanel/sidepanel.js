import { parseExtensionCommand } from '../services/commandParser.js';
import { createExtensionVoiceController } from '../services/voice.js';

const robotEl = document.getElementById('robot-avatar');
const statusDotEl = document.getElementById('status-dot');
const voiceStatusEl = document.getElementById('voice-status');
const toggleBtn = document.getElementById('toggle-handsfree');
const stopBtn = document.getElementById('stop-listening');
const directModeBtn = document.getElementById('direct-mode-btn');
const diagToggleBtn = document.getElementById('diag-toggle-btn');
const diagPanelEl = document.getElementById('diag-panel');
const langSelect = document.getElementById('lang-select');
const currentCommandEl = document.getElementById('current-command');
const actionResultEl = document.getElementById('action-result');
const commandForm = document.getElementById('command-form');
const commandInput = document.getElementById('command-input');

const dPerm = document.getElementById('d-perm');
const dRunning = document.getElementById('d-running');
const dAudio = document.getElementById('d-audio');
const dInterim = document.getElementById('d-interim');
const dFinal = document.getElementById('d-final');
const dNorm = document.getElementById('d-norm');
const dWake = document.getElementById('d-wake');
const dParsed = document.getElementById('d-parsed');
const dIndex = document.getElementById('d-index');
const dEligible = document.getElementById('d-eligible');
const dExec = document.getElementById('d-exec');
const dError = document.getElementById('d-error');
const dStop = document.getElementById('d-stop');

let directModeEnabled = false;

function setMood(mood) {
  if (robotEl) robotEl.setAttribute('data-mood', mood);
}

function setFeedback(text, isError = false) {
  if (actionResultEl) {
    actionResultEl.textContent = text;
    actionResultEl.style.color = isError ? '#fde68a' : '#f1f5f9';
  }
}

function openPermissionSetupTab() {
  const url = chrome.runtime.getURL('permission.html');
  chrome.tabs.create({ url });
}

const voice = createExtensionVoiceController({
  onStateChange: ({ handsFree, directMode, isRunning, isSpeaking, phase }) => {
    if (toggleBtn) {
      toggleBtn.textContent = handsFree ? 'Hands-Free On' : 'Enable Hands-Free';
    }
    if (stopBtn) {
      stopBtn.disabled = !handsFree && !isRunning;
    }
    if (directModeBtn) {
      directModeBtn.textContent = `Direct Voice Mode: ${directMode ? 'On' : 'Off'}`;
      directModeBtn.classList.toggle('is-on', directMode);
    }

    let label = 'Voice disabled';
    let mood = 'idle';
    let dotActive = false;

    if (isSpeaking) {
      label = 'Speaking...';
      mood = 'happy';
    } else if (isRunning && directMode) {
      label = 'Listening (Direct Mode)...';
      mood = 'listening';
      dotActive = true;
    } else if (isRunning && phase === 'wake_listening') {
      label = 'Waiting for Hey Mama';
      mood = 'idle';
      dotActive = true;
    } else if (isRunning && phase === 'command_listening') {
      label = 'Listening...';
      mood = 'listening';
      dotActive = true;
    } else if (isRunning && phase === 'followup_listening') {
      label = 'Waiting for reply...';
      mood = 'listening';
      dotActive = true;
    }

    if (voiceStatusEl) voiceStatusEl.textContent = label;
    if (statusDotEl) statusDotEl.classList.toggle('active', dotActive);
    setMood(mood);
  },
  onDiagnostic: (d) => {
    if (dPerm) dPerm.textContent = d.permissionStatus;
    if (dRunning) dRunning.textContent = d.isRunning ? 'Yes' : 'No';
    if (dAudio) dAudio.textContent = d.audioDetected ? 'Yes' : 'No';
    if (dInterim) dInterim.textContent = d.interimTranscript || '—';
    if (dFinal) dFinal.textContent = d.finalTranscript || '—';
    if (dWake) dWake.textContent = d.wakeDetected;
    if (dParsed) dParsed.textContent = d.parsedCommand;
    if (dError) dError.textContent = d.lastError;
    if (dStop) dStop.textContent = d.stopReason;
  },
  onWakeDetected: () => {
    setMood('happy');
    if (currentCommandEl) currentCommandEl.textContent = 'Wake phrase detected';
    setFeedback('Yes Mava, tell me.');
  },
  onTranscript: (transcript) => {
    handleUserCommand(transcript);
  },
  onPermissionNeeded: () => {
    setMood('error');
    setFeedback(
      'Microphone permission is required. Opening AgentX Microphone Setup tab...',
      true
    );
    openPermissionSetupTab();
  },
  onError: (msg) => {
    setMood('error');
    setFeedback(msg, true);
  },
});

function sendToYouTube(command, spokenConfirm) {
  chrome.runtime.sendMessage(
    { type: 'AGENTX_YOUTUBE_COMMAND', command },
    (response) => {
      if (chrome.runtime.lastError) {
        setMood('error');
        const msg = 'Extension background unreachable.';
        if (dExec) dExec.textContent = 'Failed';
        if (dError) dError.textContent = msg;
        setFeedback(msg, true);
        return;
      }
      if (typeof response?.eligibleCount === 'number' && dEligible) {
        dEligible.textContent = String(response.eligibleCount);
      }
      if (typeof response?.selectedIndex === 'number' && dIndex) {
        dIndex.textContent = String(response.selectedIndex);
      }
      if (!response?.ok) {
        setMood('error');
        const errText = response?.message || 'Could not execute command on YouTube.';
        if (dExec) dExec.textContent = 'Failed';
        if (dError) dError.textContent = errText;
        setFeedback(errText, true);
        voice.speak(errText);
        return;
      }
      setMood('happy');
      const okMsg = spokenConfirm || response.message || 'Done.';
      if (dExec) dExec.textContent = response.message || okMsg;
      if (dError) dError.textContent = 'None';
      setFeedback(response.message || okMsg);
      voice.speak(okMsg);
    }
  );
}

function handleUserCommand(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return;
  if (currentCommandEl) currentCommandEl.textContent = text;
  if (dFinal) dFinal.textContent = text;

  const parsed = parseExtensionCommand(text);
  if (dNorm) dNorm.textContent = parsed.normalized || '—';
  if (dIndex) {
    dIndex.textContent =
      parsed.selectedIndex !== null ? String(parsed.selectedIndex) : '—';
  }
  voice.reportParsedCommand(parsed.intent || parsed.type);

  if (parsed.type === 'STANDALONE_WAKE') {
    setMood('happy');
    setFeedback('Yes Mava, tell me.');
    voice.speak('Yes Mava, tell me.', 'command_listening');
    return;
  }

  if (parsed.type === 'STOP_LISTENING') {
    voice.disableHandsFree();
    setMood('idle');
    setFeedback('Microphone stopped.');
    return;
  }

  if (parsed.type === 'YOUTUBE_COMMAND') {
    const confirm =
      parsed.command.action === 'SEARCH_YOUTUBE'
        ? `Searching for ${parsed.command.query}.`
        : undefined;
    sendToYouTube(parsed.command, confirm);
    return;
  }

  setMood('error');
  const msg = 'Try commands like "Search Python tutorials", "Select the first video and play it", or "Pause".';
  if (dExec) dExec.textContent = 'Unrecognized';
  setFeedback(msg, true);
  voice.speak(msg);
}

toggleBtn?.addEventListener('click', async () => {
  if (!voice.speechSupported) {
    setMood('error');
    setFeedback('Speech recognition is not supported in this browser.', true);
    return;
  }
  const perm = await voice.checkMicPermission();
  if (perm === 'prompt' || perm === 'denied') {
    setMood('error');
    setFeedback(
      'Opening Microphone Setup tab. Grant permission there, then return to YouTube.',
      true
    );
    openPermissionSetupTab();
    return;
  }
  voice.enableHandsFree();
});

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'AGENTX_MIC_PERMISSION_GRANTED') {
    setMood('happy');
    setFeedback('Microphone access granted! Enabling hands-free listening...');
    voice.enableHandsFree();
  }
});

stopBtn?.addEventListener('click', () => {
  voice.disableHandsFree();
  setFeedback('Microphone stopped.');
});

directModeBtn?.addEventListener('click', () => {
  directModeEnabled = !directModeEnabled;
  voice.setDirectMode(directModeEnabled);
  setFeedback(
    directModeEnabled
      ? 'Direct Voice Mode enabled: speak commands without a wake phrase.'
      : 'Wake-word mode restored: say Hey Mama first.'
  );
});

diagToggleBtn?.addEventListener('click', () => {
  if (!diagPanelEl) return;
  const open = diagPanelEl.style.display !== 'none';
  diagPanelEl.style.display = open ? 'none' : 'block';
  diagToggleBtn.classList.toggle('is-on', !open);
});

langSelect?.addEventListener('change', (e) => {
  voice.setLocale(e.target.value);
});

commandForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const val = commandInput?.value || '';
  if (commandInput) commandInput.value = '';
  handleUserCommand(val);
});

document.querySelectorAll('.ax-chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cmd = btn.getAttribute('data-cmd');
    if (cmd) handleUserCommand(cmd);
  });
});
