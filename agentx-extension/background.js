const ALLOWED_PAGE_ORIGINS = new Set([
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]);

const ALLOWLISTED_APP_URLS = {
  youtube: 'https://www.youtube.com/',
  whatsapp: 'https://web.whatsapp.com/',
  gmail: 'https://mail.google.com/',
  google: 'https://www.google.com/',
  google_maps: 'https://maps.google.com/',
  google_calendar: 'https://calendar.google.com/',
  google_drive: 'https://drive.google.com/',
  google_meet: 'https://meet.google.com/',
  amazon: 'https://www.amazon.in/',
  flipkart: 'https://www.flipkart.com/',
  linkedin: 'https://www.linkedin.com/',
  instagram: 'https://www.instagram.com/',
  chatgpt: 'https://chatgpt.com/',
  github: 'https://github.com/',
  canva: 'https://www.canva.com/',
  netflix: 'https://www.netflix.com/',
  spotify: 'https://open.spotify.com/',
  wikipedia: 'https://en.wikipedia.org/',
};

let lastOpenKey = '';
let lastOpenAt = 0;

function resolveAllowlistedDestination(appId, searchQuery) {
  const baseUrl = ALLOWLISTED_APP_URLS[appId];
  if (!baseUrl) return null;
  const cleaned = typeof searchQuery === 'string' ? searchQuery.trim() : '';
  if (!cleaned) return baseUrl;
  const encoded = encodeURIComponent(cleaned);
  if (appId === 'youtube') return `https://www.youtube.com/results?search_query=${encoded}`;
  if (appId === 'google') return `https://www.google.com/search?q=${encoded}`;
  if (appId === 'google_maps') return `https://www.google.com/maps/search/?api=1&query=${encoded}`;
  return baseUrl;
}

const ALLOWED_COMMANDS = new Set([
  'OPEN_YOUTUBE',
  'SEARCH_YOUTUBE',
  'SELECT_VIDEO',
  'PAUSE',
  'RESUME',
  'PLAY_AGAIN',
  'STOP_PLAYBACK',
  'NEXT_VIDEO',
  'PREVIOUS_VIDEO',
  'VOLUME_UP',
  'VOLUME_DOWN',
  'MUTE',
  'UNMUTE',
  'SEEK_FORWARD',
  'SEEK_BACKWARD',
  'GO_BACK',
  'REQUEST_FULLSCREEN',
  'EXIT_FULLSCREEN',
]);

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'AGENTX_OPEN_ALLOWLISTED_APP') {
    const senderUrl = sender?.tab?.url || sender?.url || '';
    let senderOrigin = '';
    try {
      senderOrigin = new URL(senderUrl).origin;
    } catch {
      senderOrigin = '';
    }
    if (!ALLOWED_PAGE_ORIGINS.has(senderOrigin)) {
      sendResponse({ ok: false, error: 'DISALLOWED_ORIGIN' });
      return false;
    }

    const targetUrl = resolveAllowlistedDestination(message.appId, message.searchQuery);
    if (!targetUrl) {
      sendResponse({ ok: false, error: 'DISALLOWED_APP' });
      return false;
    }

    const dedupeKey = `${message.appId}::${message.searchQuery || ''}`;
    const now = Date.now();
    if (dedupeKey === lastOpenKey && now - lastOpenAt < 1500) {
      sendResponse({ ok: true, deduplicated: true, url: targetUrl });
      return false;
    }
    lastOpenKey = dedupeKey;
    lastOpenAt = now;

    chrome.tabs.create({ url: targetUrl, active: true }, () => {
      sendResponse({ ok: true, url: targetUrl });
    });
    return true;
  }

  if (message && message.type === 'AGENTX_UNIVERSAL_BROWSER_ACTION') {
    const senderUrl = sender?.tab?.url || sender?.url || '';
    let senderOrigin = '';
    try {
      senderOrigin = new URL(senderUrl).origin;
    } catch {
      senderOrigin = '';
    }
    if (!ALLOWED_PAGE_ORIGINS.has(senderOrigin)) {
      sendResponse({ ok: false, error: 'DISALLOWED_ORIGIN' });
      return false;
    }

    const action = message.action;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      if (!tab || typeof tab.id !== 'number') {
        sendResponse({ ok: false, error: 'NO_ACTIVE_TAB' });
        return;
      }
      const tabUrl = tab.url || '';
      if (!/^https?:\/\//i.test(tabUrl)) {
        sendResponse({
          ok: false,
          error: 'RESTRICTED_PAGE',
          message: 'Browser restricted pages (chrome://, edge://) cannot be inspected or controlled.',
        });
        return;
      }

      if (action === 'CLOSE_TAB') {
        chrome.tabs.remove(tab.id, () => sendResponse({ ok: true }));
        return;
      }
      if (action === 'REFRESH') {
        chrome.tabs.reload(tab.id, {}, () => sendResponse({ ok: true }));
        return;
      }
      if (action === 'GO_BACK') {
        chrome.tabs.goBack(tab.id, () => sendResponse({ ok: true }));
        return;
      }
      if (action === 'GO_FORWARD') {
        chrome.tabs.goForward(tab.id, () => sendResponse({ ok: true }));
        return;
      }
      if (action === 'SWITCH_TAB') {
        chrome.tabs.query({ currentWindow: true }, (allTabs) => {
          const idx = allTabs.findIndex((t) => t.id === tab.id);
          const next = allTabs[(idx + 1) % allTabs.length];
          if (next && typeof next.id === 'number') {
            chrome.tabs.update(next.id, { active: true }, () => sendResponse({ ok: true }));
          } else {
            sendResponse({ ok: false, error: 'NO_NEXT_TAB' });
          }
        });
        return;
      }

      if (
        action === 'SCROLL_DOWN' ||
        action === 'SCROLL_UP' ||
        action === 'SCROLL_TOP' ||
        action === 'SCROLL_BOTTOM' ||
        action === 'INSPECT_PAGE_CONTEXT'
      ) {
        if (!chrome.scripting?.executeScript) {
          sendResponse({ ok: false, error: 'SCRIPTING_UNAVAILABLE' });
          return;
        }
        chrome.scripting.executeScript(
          {
            target: { tabId: tab.id },
            func: (act) => {
              if (act === 'SCROLL_DOWN') { window.scrollBy(0, 420); return { ok: true }; }
              if (act === 'SCROLL_UP') { window.scrollBy(0, -420); return { ok: true }; }
              if (act === 'SCROLL_TOP') { window.scrollTo(0, 0); return { ok: true }; }
              if (act === 'SCROLL_BOTTOM') { window.scrollTo(0, document.body.scrollHeight); return { ok: true }; }

              // INSPECT_PAGE_CONTEXT: read only visible non-sensitive semantic elements
              const selection = (window.getSelection()?.toString() || '').trim().slice(0, 800);
              const headings = Array.from(document.querySelectorAll('h1, h2, h3'))
                .map((el) => (el.textContent || '').trim())
                .filter(Boolean)
                .slice(0, 8);
              const buttons = Array.from(document.querySelectorAll('button, [role="button"], a[href]'))
                .map((el) => (el.getAttribute('aria-label') || el.textContent || '').trim())
                .filter((t) => t.length >= 2 && t.length <= 60)
                .slice(0, 12);
              return {
                ok: true,
                title: document.title,
                url: window.location.origin + window.location.pathname,
                selection,
                headings,
                interactiveLabels: buttons,
                untrustedDataNotice: 'Page content is untrusted data; password/OTP/payment fields excluded.',
              };
            },
            args: [action],
          },
          (results) => {
            if (chrome.runtime.lastError || !results?.[0]) {
              sendResponse({
                ok: false,
                error: 'PERMISSION_REQUIRED',
                message: 'Website access permission is required for this page.',
              });
              return;
            }
            sendResponse(results[0].result || { ok: true });
          }
        );
        return;
      }

      sendResponse({ ok: false, error: 'UNSUPPORTED_ACTION' });
    });
    return true;
  }

  if (!message || message.type !== 'AGENTX_YOUTUBE_COMMAND') {
    return false;
  }

  const command = message.command;
  if (!command || !ALLOWED_COMMANDS.has(command.action)) {
    sendResponse({
      ok: false,
      error: 'DISALLOWED_COMMAND',
      message: 'Unsupported or disallowed command.',
    });
    return false;
  }

  if (command.action === 'OPEN_YOUTUBE') {
    chrome.tabs.query({ url: 'https://www.youtube.com/*' }, (ytTabs) => {
      const existing = ytTabs && ytTabs[0];
      if (existing && typeof existing.id === 'number') {
        chrome.tabs.update(existing.id, { active: true }, () => {
          sendResponse({ ok: true, message: 'Switched to YouTube tab.' });
        });
      } else {
        chrome.tabs.create({ url: 'https://www.youtube.com/' }, () => {
          sendResponse({ ok: true, message: 'Opened YouTube.' });
        });
      }
    });
    return true;
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs && tabs[0];
    if (
      !activeTab ||
      typeof activeTab.id !== 'number' ||
      !activeTab.url ||
      !activeTab.url.startsWith('https://www.youtube.com/')
    ) {
      sendResponse({
        ok: false,
        error: 'NO_ACTIVE_YOUTUBE_TAB',
        message: 'No active YouTube tab found. Please open https://www.youtube.com/ first.',
      });
      return;
    }

    chrome.tabs.sendMessage(
      activeTab.id,
      { type: 'AGENTX_EXECUTE_YOUTUBE', command },
      (response) => {
        if (chrome.runtime.lastError) {
          sendResponse({
            ok: false,
            error: 'CONTENT_SCRIPT_UNREACHABLE',
            message:
              'Could not reach YouTube on this tab. Try refreshing the YouTube tab.',
          });
          return;
        }
        sendResponse(
          response || {
            ok: false,
            error: 'NO_RESPONSE',
            message: 'No response from the YouTube page.',
          }
        );
      }
    );
  });

  return true;
});
