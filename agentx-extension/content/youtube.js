(() => {
  const ALLOWED_COMMANDS = new Set([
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

  function getActiveVideo() {
    const main = document.querySelector('video.html5-main-video');
    if (main) {
      const rect = main.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) return main;
    }
    const allVideos = Array.from(document.querySelectorAll('video'));
    const visible = allVideos.find((v) => {
      const r = v.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && v.readyState > 0;
    });
    return visible || main || allVideos[0] || null;
  }

  function isVideoUnavailable() {
    const errEl = document.querySelector('ytd-watch-error-renderer');
    if (!errEl) return false;
    const style = window.getComputedStyle(errEl);
    return style.display !== 'none' && errEl.textContent.trim().length > 0;
  }

  function isExcludedNode(node) {
    if (!node) return true;
    if (
      node.closest('ytd-ad-slot-renderer') ||
      node.closest('ytd-promoted-sparkles-web-renderer') ||
      node.closest('ytd-reel-shelf-renderer') ||
      node.closest('ytd-rich-shelf-renderer[is-shorts]') ||
      node.closest('ytd-channel-renderer') ||
      node.querySelector('ytd-badge-supported-renderer[aria-label*="Ad"]') ||
      node.querySelector('[aria-label*="Sponsored"]')
    ) {
      return true;
    }
    return false;
  }

  function getEligibleVideos() {
    const selectors = [
      'ytd-video-renderer',
      'ytd-rich-item-renderer',
      'ytd-compact-video-renderer',
    ];
    const seenHrefs = new Set();
    const eligible = [];

    for (const sel of selectors) {
      const cards = Array.from(document.querySelectorAll(sel));
      for (const card of cards) {
        if (isExcludedNode(card)) continue;

        const style = window.getComputedStyle(card);
        if (style.display === 'none' || style.visibility === 'hidden') continue;

        const link =
          card.querySelector('a#video-title-link') ||
          card.querySelector('a#video-title') ||
          card.querySelector('a#thumbnail[href*="/watch?v="]');
        const href = link?.getAttribute('href') || '';
        if (!href || !href.includes('/watch?v=') || href.includes('/shorts/')) {
          continue;
        }
        if (seenHrefs.has(href)) continue;
        seenHrefs.add(href);

        const title =
          link.getAttribute('title') ||
          link.textContent?.trim() ||
          card.querySelector('#video-title')?.textContent?.trim() ||
          `Video #${eligible.length + 1}`;
        eligible.push({ link, title });
      }
      if (eligible.length > 0 && sel === 'ytd-video-renderer') {
        // On search pages, prioritize primary search results
        break;
      }
    }

    return eligible;
  }

  async function waitForEligibleVideos(timeoutMs = 2500) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const list = getEligibleVideos();
      if (list.length > 0) return list;
      await new Promise((r) => setTimeout(r, 200));
    }
    return getEligibleVideos();
  }

  async function executeYouTubeCommand(command) {
    if (!command || !ALLOWED_COMMANDS.has(command.action)) {
      return { ok: false, message: 'Unsupported command.' };
    }

    switch (command.action) {
      case 'SEARCH_YOUTUBE': {
        const query = String(command.query || '').trim();
        if (!query) {
          return { ok: false, message: 'Please provide a search topic.' };
        }
        const targetUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(
          query
        )}`;
        window.location.assign(targetUrl);
        return { ok: true, message: `Searching YouTube for "${query}".` };
      }

      case 'SELECT_VIDEO': {
        const index = Math.max(1, Math.min(10, Number(command.index) || 1));
        const results = await waitForEligibleVideos(2500);
        if (results.length === 0) {
          return {
            ok: false,
            eligibleCount: 0,
            selectedIndex: index,
            message: 'No eligible videos found on this page.',
          };
        }
        const target = results[index - 1];
        if (!target) {
          return {
            ok: false,
            eligibleCount: results.length,
            selectedIndex: index,
            message: `Only ${results.length} eligible videos found; cannot select #${index}.`,
          };
        }
        target.link.click();
        return {
          ok: true,
          eligibleCount: results.length,
          selectedIndex: index,
          message: `Opening "${target.title}".`,
        };
      }

      case 'PAUSE': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.pause();
        if (!video.paused) {
          return { ok: false, message: 'Could not confirm video pause.' };
        }
        return { ok: true, message: 'Paused video.' };
      }

      case 'STOP_PLAYBACK': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.pause();
        video.currentTime = 0;
        return { ok: true, message: 'Stopped playback.' };
      }

      case 'RESUME': {
        if (isVideoUnavailable()) {
          return { ok: false, message: 'This video is unavailable.' };
        }
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        try {
          await video.play();
          if (video.paused) {
            return { ok: false, message: 'Video did not start playing.' };
          }
          return { ok: true, message: 'Playing video.' };
        } catch {
          return {
            ok: false,
            message: 'Playback blocked by browser autoplay rules. Click Play on the video.',
          };
        }
      }

      case 'PLAY_AGAIN': {
        if (isVideoUnavailable()) {
          return { ok: false, message: 'This video is unavailable.' };
        }
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        try {
          if (video.ended || video.currentTime >= (video.duration || 0) - 0.5) {
            video.currentTime = 0;
          }
          await video.play();
          if (video.paused) {
            return { ok: false, message: 'Video did not start playing.' };
          }
          return { ok: true, message: 'Playing video.' };
        } catch {
          return {
            ok: false,
            message: 'Playback blocked by browser autoplay rules. Click Play on the video.',
          };
        }
      }
      case 'NEXT_VIDEO': {
        const nextBtn = document.querySelector('.ytp-next-button');
        if (!nextBtn) return { ok: false, message: 'Next video button unavailable.' };
        nextBtn.click();
        return { ok: true, message: 'Skipped to next video.' };
      }

      case 'PREVIOUS_VIDEO': {
        const prevBtn = document.querySelector('.ytp-prev-button');
        if (prevBtn && prevBtn.getAttribute('aria-disabled') !== 'true') {
          prevBtn.click();
          return { ok: true, message: 'Returned to previous video.' };
        }
        window.history.back();
        return { ok: true, message: 'Navigated to previous page.' };
      }

      case 'VOLUME_UP': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.volume = Math.min(1, Number((video.volume + 0.15).toFixed(2)));
        if (video.muted && video.volume > 0) video.muted = false;
        return {
          ok: true,
          message: `Volume increased to ${Math.round(video.volume * 100)}%.`,
        };
      }

      case 'VOLUME_DOWN': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.volume = Math.max(0, Number((video.volume - 0.15).toFixed(2)));
        return {
          ok: true,
          message: `Volume decreased to ${Math.round(video.volume * 100)}%.`,
        };
      }

      case 'MUTE': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.muted = true;
        return { ok: true, message: 'Muted video.' };
      }

      case 'UNMUTE': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        video.muted = false;
        return { ok: true, message: 'Unmuted video.' };
      }

      case 'SEEK_FORWARD': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        const secs = Math.max(1, Number(command.seconds) || 10);
        const hasDuration = Number.isFinite(video.duration) && video.duration > 0;
        const maxSeek = hasDuration
          ? video.duration
          : video.seekable?.length > 0
          ? video.seekable.end(video.seekable.length - 1)
          : NaN;

        if (!Number.isFinite(maxSeek)) {
          return {
            ok: false,
            message: 'Cannot seek forward on this live or unbuffered stream.',
          };
        }
        const prev = video.currentTime;
        const target = Math.min(maxSeek, prev + secs);
        video.currentTime = target;
        return {
          ok: true,
          message: `Forwarded ${Math.round(target - prev)} seconds.`,
        };
      }

      case 'SEEK_BACKWARD': {
        const video = getActiveVideo();
        if (!video) return { ok: false, message: 'No active video player found.' };
        const secs = Math.max(1, Number(command.seconds) || 10);
        const minSeek =
          video.seekable?.length > 0 ? video.seekable.start(0) : 0;
        if (!Number.isFinite(video.currentTime)) {
          return { ok: false, message: 'Current playback position unavailable.' };
        }
        const prev = video.currentTime;
        const target = Math.max(minSeek, prev - secs);
        video.currentTime = target;
        return {
          ok: true,
          message: `Rewound ${Math.round(prev - target)} seconds.`,
        };
      }

      case 'GO_BACK': {
        window.history.back();
        return { ok: true, message: 'Navigated back.' };
      }

      case 'REQUEST_FULLSCREEN': {
        if (document.fullscreenElement) {
          return { ok: true, message: 'Already in fullscreen.' };
        }
        const fsBtn = document.querySelector('.ytp-fullscreen-button');
        if (fsBtn) {
          fsBtn.click();
          return { ok: true, message: 'Requested fullscreen.' };
        }
        const player = document.querySelector('#movie_player') || getActiveVideo();
        if (player?.requestFullscreen) {
          try {
            await player.requestFullscreen();
            return { ok: true, message: 'Entered fullscreen.' };
          } catch {
            return {
              ok: false,
              message: 'Browser blocked fullscreen without a direct page click.',
            };
          }
        }
        return { ok: false, message: 'Fullscreen control not found on this page.' };
      }

      case 'EXIT_FULLSCREEN': {
        if (!document.fullscreenElement) {
          return { ok: true, message: 'Not currently in fullscreen.' };
        }
        try {
          await document.exitFullscreen();
          return { ok: true, message: 'Exited fullscreen.' };
        } catch {
          const fsBtn = document.querySelector('.ytp-fullscreen-button');
          if (fsBtn) {
            fsBtn.click();
            return { ok: true, message: 'Exited fullscreen.' };
          }
          return { ok: false, message: 'Could not exit fullscreen.' };
        }
      }

      default:
        return { ok: false, message: 'Unsupported command.' };
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || message.type !== 'AGENTX_EXECUTE_YOUTUBE') {
      return false;
    }

    executeYouTubeCommand(message.command)
      .then((res) => sendResponse(res))
      .catch((err) =>
        sendResponse({
          ok: false,
          message: err?.message || 'Failed to execute YouTube command.',
        })
      );
    return true;
  });
})();
