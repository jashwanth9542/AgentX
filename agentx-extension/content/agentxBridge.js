(() => {
  const ALLOWED_ORIGINS = new Set([
    'http://127.0.0.1:4173',
    'http://localhost:4173',
    'http://localhost:5173',
    'http://127.0.0.1:5173',
  ]);

  if (!ALLOWED_ORIGINS.has(window.location.origin)) {
    return;
  }

  document.documentElement.dataset.agentxExtensionReady = 'true';
  window.dispatchEvent(new CustomEvent('AGENTX_EXTENSION_READY'));

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    if (!ALLOWED_ORIGINS.has(event.origin)) return;
    const data = event.data;
    if (!data || data.type !== 'AGENTX_OPEN_ALLOWLISTED_APP') return;
    if (typeof data.appId !== 'string') return;

    chrome.runtime.sendMessage(
      {
        type: 'AGENTX_OPEN_ALLOWLISTED_APP',
        appId: data.appId,
        searchQuery: typeof data.searchQuery === 'string' ? data.searchQuery : undefined,
        requestId: typeof data.requestId === 'string' ? data.requestId : undefined,
      },
      (response) => {
        if (chrome.runtime.lastError) {
          window.postMessage(
            {
              type: 'AGENTX_OPEN_ALLOWLISTED_APP_RESULT',
              requestId: data.requestId,
              ok: false,
              error: chrome.runtime.lastError.message,
            },
            event.origin
          );
          return;
        }
        window.postMessage(
          {
            type: 'AGENTX_OPEN_ALLOWLISTED_APP_RESULT',
            requestId: data.requestId,
            ...(response || { ok: false }),
          },
          event.origin
        );
      }
    );
  });
})();
