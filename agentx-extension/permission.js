const grantBtn = document.getElementById('grant-mic-btn');
const returnBtn = document.getElementById('return-yt-btn');
const statusEl = document.getElementById('perm-status');

function setStatus(message, tone = 'info') {
  if (!statusEl) return;
  statusEl.textContent = message;
  if (tone === 'success') {
    statusEl.style.borderColor = 'rgba(52, 211, 153, 0.5)';
    statusEl.style.color = '#a7f3d0';
  } else if (tone === 'error') {
    statusEl.style.borderColor = 'rgba(251, 191, 36, 0.5)';
    statusEl.style.color = '#fde68a';
  } else {
    statusEl.style.borderColor = 'rgba(255, 255, 255, 0.1)';
    statusEl.style.color = '#f1f5f9';
  }
}

grantBtn?.addEventListener('click', async () => {
  if (!navigator.mediaDevices?.getUserMedia) {
    setStatus('Microphone API (getUserMedia) is not supported in this browser.', 'error');
    return;
  }

  grantBtn.disabled = true;
  setStatus('Requesting microphone permission...');

  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    // Immediately stop all temporary audio tracks after permission is granted
    stream.getTracks().forEach((track) => track.stop());

    setStatus(
      'Microphone access granted! You can now return to YouTube and use hands-free voice.',
      'success'
    );
    if (returnBtn) returnBtn.style.display = 'inline-flex';

    chrome.runtime.sendMessage({ type: 'AGENTX_MIC_PERMISSION_GRANTED' }, () => {
      // Ignore if side panel is currently closed
      void chrome.runtime.lastError;
    });
  } catch (err) {
    grantBtn.disabled = false;
    const name = err?.name || '';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
      setStatus(
        'Microphone permission was denied. Click the site settings icon in Chrome’s address bar, set Microphone to Allow, and try again.',
        'error'
      );
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      setStatus(
        'No microphone was detected on this device. Connect a microphone and try again.',
        'error'
      );
    } else {
      setStatus(
        `Could not access microphone: ${err?.message || name || 'Unknown error'}`,
        'error'
      );
    }
  }
});

returnBtn?.addEventListener('click', () => {
  chrome.tabs.query({ url: 'https://www.youtube.com/*' }, (tabs) => {
    const ytTab = tabs && tabs[0];
    if (ytTab && typeof ytTab.id === 'number') {
      chrome.tabs.update(ytTab.id, { active: true }, () => {
        window.close();
      });
    } else {
      chrome.tabs.create({ url: 'https://www.youtube.com/' }, () => {
        window.close();
      });
    }
  });
});
