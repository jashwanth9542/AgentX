const WAKE_PATTERNS = [
  /^(?:hey|hello|hi)[,\s]+(?:agent\s*x|agent\s*ex|agent-x|agentx)\b[,:\s-]*(.*)$/i,
  /^(?:hey)[,\s]+(?:mama|mamma|maava|mava|bro)\b[,:\s-]*(.*)$/i,
];

const NUMBER_WORDS = new Map([
  ['1', 1], ['1st', 1], ['first', 1], ['one', 1], ['pehla', 1], ['pehle', 1], ['pahla', 1], ['okati', 1],
  ['2', 2], ['2nd', 2], ['second', 2], ['two', 2], ['doosra', 2], ['dusra', 2], ['rendu', 2], ['rendava', 2],
  ['3', 3], ['3rd', 3], ['third', 3], ['three', 3], ['teesra', 3], ['tisra', 3], ['moodu', 3],
  ['4', 4], ['4th', 4], ['fourth', 4], ['four', 4], ['chautha', 4], ['naalugu', 4],
  ['5', 5], ['5th', 5], ['fifth', 5], ['five', 5], ['panchwa', 5], ['aidu', 5],
  ['6', 6], ['6th', 6], ['sixth', 6], ['six', 6], ['chhatha', 6], ['aaru', 6],
  ['7', 7], ['7th', 7], ['seventh', 7], ['seven', 7], ['saatwa', 7], ['edu', 7],
  ['8', 8], ['8th', 8], ['eighth', 8], ['eight', 8], ['aathwa', 8], ['enimidi', 8],
  ['9', 9], ['9th', 9], ['ninth', 9], ['nine', 9], ['nauwa', 9], ['tommidi', 9],
  ['10', 10], ['10th', 10], ['tenth', 10], ['ten', 10], ['daswa', 10], ['padi', 10],
]);

export function matchWakePhrase(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^[,.!?\s-]+/, '')
    .replace(/[.!?।]+$/g, '')
    .trim();

  for (const rx of WAKE_PATTERNS) {
    const m = cleaned.match(rx);
    if (m) {
      const remainder = (m[1] || '').replace(/^[,.!?\s-]+/, '').trim();
      return { matched: true, isStandalone: remainder.length === 0, remainder };
    }
  }
  return { matched: false, isStandalone: false, remainder: cleaned };
}

export function normalizeExtensionText(raw) {
  const wake = matchWakePhrase(raw);
  let text = (wake.matched ? wake.remainder : String(raw || ''))
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.!?।]+$/g, '')
    .trim();

  const leading = [
    /^(?:please|kindly)\s+/i,
    /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
    /^(?:mava|mama|bro)\s+/i,
  ];
  for (let i = 0; i < 3; i += 1) {
    let changed = false;
    for (const rx of leading) {
      if (rx.test(text)) {
        text = text.replace(rx, '').trim();
        changed = true;
      }
    }
    if (!changed) break;
  }

  text = text.replace(/\s+(?:for me|please|bro|mava|mama)$/i, '').trim();
  return { wake, normalized: text };
}

function parseVideoSelectionIndex(lower) {
  // Match English, Telugu, and Hindi selection patterns for 1..10
  const patterns = [
    /(?:select|open|play|click|watch|pick|choose|chalao|kholo|play\s+cheyyi)\s+(?:the\s+)?(?:(?:video\s+)?(?:number\s+|no\.?\s*)?)?([a-z0-9]+)(?:\s+video|\s+result)?/i,
    /(?:the\s+)?([a-z0-9]+)\s+video\s+(?:select|open|play|click|chalao|kholo|cheyyi|play\s+cheyyi)/i,
    /^(?:the\s+)?([a-z0-9]+)\s+video(?:\s+result)?(?:\s+and\s+(?:play|open|watch)\s+it)?$/i,
    /video\s+(?:number\s+|no\.?\s*)?([a-z0-9]+)/i,
  ];

  for (const rx of patterns) {
    const m = lower.match(rx);
    if (m?.[1]) {
      const token = m[1].toLowerCase();
      if (NUMBER_WORDS.has(token)) {
        return NUMBER_WORDS.get(token);
      }
    }
  }
  return null;
}

export function parseExtensionCommand(raw) {
  const { wake, normalized } = normalizeExtensionText(raw);

  if (wake.matched && wake.isStandalone) {
    return {
      type: 'STANDALONE_WAKE',
      raw,
      normalized: '',
      intent: 'standalone_wake',
      selectedIndex: null,
    };
  }

  if (!normalized) {
    return {
      type: 'UNKNOWN',
      raw,
      normalized: '',
      intent: 'unknown',
      selectedIndex: null,
    };
  }

  const lower = normalized.toLowerCase();

  if (/\b(stop\s+listening|disable\s+voice|mic\s+off)\b/i.test(lower)) {
    return {
      type: 'STOP_LISTENING',
      raw,
      normalized,
      intent: 'stop_listening',
      selectedIndex: null,
    };
  }

  if (/^(?:open|launch|go\s+to)\s+youtube$/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'open_youtube',
      selectedIndex: null,
      command: { action: 'OPEN_YOUTUBE' },
    };
  }

  // Priority: Specific video selection (1..10) BEFORE generic play/resume
  const selectedIndex = parseVideoSelectionIndex(lower);
  if (selectedIndex !== null) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'select_video',
      selectedIndex,
      command: {
        action: 'SELECT_VIDEO',
        index: selectedIndex,
        autoplay: /\b(play|watch|chalao|cheyyi)\b/i.test(lower),
      },
    };
  }

  // Search YouTube
  const searchMatch =
    normalized.match(/^(?:search\s+youtube\s+for|youtube\s+search\s+for|search\s+for|search)\s+(.+?)(?:\s+on\s+youtube)?$/i) ||
    normalized.match(/^find\s+(.+?)(?:\s+on\s+youtube)?$/i) ||
    normalized.match(/^(.+?)\s+(?:search\s+cheyyi|search\s+karo|khojo)$/i);
  if (searchMatch?.[1]) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'search_youtube',
      selectedIndex: null,
      command: { action: 'SEARCH_YOUTUBE', query: searchMatch[1].trim() },
    };
  }

  // Player & Navigation Controls
  if (/\b(exit\s+fullscreen|leave\s+fullscreen|close\s+fullscreen)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'exit_fullscreen',
      selectedIndex: null,
      command: { action: 'EXIT_FULLSCREEN' },
    };
  }

  if (/\b(request\s+fullscreen|fullscreen|full\s+screen)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'request_fullscreen',
      selectedIndex: null,
      command: { action: 'REQUEST_FULLSCREEN' },
    };
  }

  if (/\b(pause|pause\s+video|pause\s+it)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'pause',
      selectedIndex: null,
      command: { action: 'PAUSE' },
    };
  }

  if (/\b(stop\s+playback|stop\s+(?:the\s+)?video|stop\s+playing|stop\s+it)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'stop_playback',
      selectedIndex: null,
      command: { action: 'STOP_PLAYBACK' },
    };
  }

  if (/\b(play\s+again|replay|restart\s+video)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'play_again',
      selectedIndex: null,
      command: { action: 'PLAY_AGAIN' },
    };
  }

  if (/^(?:resume|resume\s+video|resume\s+playback|play|play\s+it|continue|continue\s+playing)$/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'resume',
      selectedIndex: null,
      command: { action: 'RESUME' },
    };
  }

  if (/\b(next\s+video|play\s+next|skip\s+video|next)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'next_video',
      selectedIndex: null,
      command: { action: 'NEXT_VIDEO' },
    };
  }

  if (/\b(previous\s+video|prev\s+video|play\s+previous)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'previous_video',
      selectedIndex: null,
      command: { action: 'PREVIOUS_VIDEO' },
    };
  }

  if (/\b(increase\s+volume|volume\s+up|louder|raise\s+volume)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'volume_up',
      selectedIndex: null,
      command: { action: 'VOLUME_UP' },
    };
  }

  if (/\b(decrease\s+volume|volume\s+down|lower\s+volume|quieter)\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'volume_down',
      selectedIndex: null,
      command: { action: 'VOLUME_DOWN' },
    };
  }

  if (/\bunmute\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'unmute',
      selectedIndex: null,
      command: { action: 'UNMUTE' },
    };
  }

  if (/\bmute\b/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'mute',
      selectedIndex: null,
      command: { action: 'MUTE' },
    };
  }

  const fwdMatch = lower.match(
    /\b(?:forward|seek\s+forward|skip\s+forward|fast\s+forward|skip)\s*(?:by\s+)?(\d+)?\s*(?:seconds?|secs?|s)?\b/i
  );
  if (fwdMatch && !/\bvideo\b/i.test(lower)) {
    const secs = fwdMatch[1] ? Number(fwdMatch[1]) : 10;
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'seek_forward',
      selectedIndex: null,
      command: { action: 'SEEK_FORWARD', seconds: secs > 0 ? secs : 10 },
    };
  }

  const backSeekMatch = lower.match(
    /\b(?:backward|seek\s+backward|rewind|skip\s+backward|go\s+back|back)\s+(\d+)\s*(?:seconds?|secs?|s)\b/i
  ) || lower.match(/\b(backward|seek\s+backward|rewind|skip\s+backward)\b/i);
  if (backSeekMatch) {
    const secs =
      backSeekMatch[1] && /^\d+$/.test(backSeekMatch[1])
        ? Number(backSeekMatch[1])
        : 10;
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'seek_backward',
      selectedIndex: null,
      command: { action: 'SEEK_BACKWARD', seconds: secs > 0 ? secs : 10 },
    };
  }

  if (/\b(go\s+back|previous\s+page|navigate\s+back)\b/i.test(lower) || /^back$/i.test(lower)) {
    return {
      type: 'YOUTUBE_COMMAND',
      raw,
      normalized,
      intent: 'go_back',
      selectedIndex: null,
      command: { action: 'GO_BACK' },
    };
  }

  return {
    type: 'UNKNOWN',
    raw,
    normalized,
    intent: 'unknown',
    selectedIndex: null,
  };
}
