import type {
  ParsedCommand,
  PendingClarificationIntent,
  SupportedAppId,
} from '../types/commands';
import { validatePublicHttpsUrl } from './appLauncher';
import { parseNaturalReminder } from './reminderParser';
import { parseSmartReminderExpression } from './smartPlannerService';
import { matchWakePhrase } from './wakeVoiceHelper';
import { parseYouTubeVideoId } from './youtubePlayerService';

const WAKE_PREFIXES = [
  /^(?:hey|hello|hi)[,\s]+agent\s*(?:x|ex|ix)[,:\s-]*/i,
  /^agent\s*(?:x|ex|ix)[,:\s-]*/i,
  /^(?:hey|hello|hi)[,\s]+(?:mama|mamma|maava|mava|bro|buddy)[,:\s-]*/i,
  /^mava[,:\s-]*/i,
  /^మావ[,:\s-]*/i,
  /^मावा[,:\s-]*/i,
  /^हे\s+एजेंटएक्स[,:\s]*/i,
];

export function normalizeCommandText(raw: string): string {
  let text = raw.trim().replace(/\s+/g, ' ');
  text = text.replace(/[.!?।]+$/g, '').trim();

  for (const rx of WAKE_PREFIXES) {
    if (rx.test(text)) {
      text = text.replace(rx, '').trim();
      break;
    }
  }
  text = text.replace(/^(open|launch|start|visit|go to)\s+(?:the|a|an)\s+/i, '$1 ');
  return text.trim();
}

function stripConversationalFillers(text: string): string {
  let out = text.trim();
  const leadingFillers = [
    /^(?:please|kindly)\s+/i,
    /^(?:can|could|would|will)\s+you\s+(?:please\s+)?/i,
    /^(?:mava|mama|bro)\s+/i,
    /^(?:aaj\s+ka|today'?s)\s+(?=(?:cricket|tech|technology|sports)\s+news)/i,
  ];
  for (let i = 0; i < 3; i += 1) {
    let changed = false;
    for (const rx of leadingFillers) {
      if (rx.test(out)) {
        out = out.replace(rx, '').trim();
        changed = true;
      }
    }
    if (!changed) break;
  }

  out = out
    .replace(/\s+(?:for me|please|right now|now|mava|mama|bro)$/i, '')
    .trim();
  return out;
}

const STOP_PATTERNS = [
  /^(stop|cancel|quiet|silence|stop speaking|stop listening|disable voice|turn off microphone|shut up)$/i,
  /^(ఆపు|ఆపండి|బంద్ చేయి|మాట్లాడకు)$/i,
  /^(रुको|बंद करो|चुप हो जाओ|बोलना बंद करो)$/i,
];

const APP_KEYWORDS: { id: Exclude<SupportedAppId, 'custom_domain'>; patterns: RegExp[] }[] = [
  {
    id: 'whatsapp',
    patterns: [/\bwhatsapp\b/i, /\bwhats\s*app\b/i, /వాట్సాప్/, /व्हाट्सएप/],
  },
  {
    id: 'youtube',
    patterns: [/\byoutube\b/i, /\byou\s*tube\b/i, /యూట్యూబ్/, /यूट्यूब/],
  },
  {
    id: 'gmail',
    patterns: [/\bgmail\b/i, /\bemail\b/i, /జీమెయిల్/, /जीमेल/],
  },
  {
    id: 'google_maps',
    patterns: [/\bgoogle\s*maps\b/i, /\bmaps\b/i, /గూగుల్\s*మ్యాప్స్/, /गूगल\s*मैप्स/],
  },
  {
    id: 'google_calendar',
    patterns: [
      /\bgoogle\s*calendar\b/i,
      /\bmy\s*calendar\b/i,
      /\bcalendar\b/i,
      /క్యాలెండర్/,
      /कैलेंडर/,
    ],
  },
  {
    id: 'google_drive',
    patterns: [/\bgoogle\s*drive\b/i, /\bdrive\b/i, /డ్రైవ్/, /ड्राइव/],
  },
  {
    id: 'google_meet',
    patterns: [/\bgoogle\s*meet\b/i, /\bmeet\b/i, /మీట్/, /मीट/],
  },
  {
    id: 'amazon',
    patterns: [/\bamazon\b/i, /అమెజాన్/, /अमेज़न/],
  },
  {
    id: 'flipkart',
    patterns: [/\bflipkart\b/i, /ఫ్లిప్‌కార్ట్/, /फ्लिपकार्ट/],
  },
  {
    id: 'linkedin',
    patterns: [/\blinkedin\b/i],
  },
  {
    id: 'instagram',
    patterns: [/\binstagram\b/i, /\binsta\b/i],
  },
  {
    id: 'chatgpt',
    patterns: [/\bchatgpt\b/i, /\bchat\s*gpt\b/i],
  },
  {
    id: 'github',
    patterns: [/\bgithub\b/i, /\bgit\s*hub\b/i],
  },
  {
    id: 'canva',
    patterns: [/\bcanva\b/i],
  },
  {
    id: 'netflix',
    patterns: [/\bnetflix\b/i],
  },
  {
    id: 'spotify',
    patterns: [/\bspotify\b/i],
  },
  {
    id: 'wikipedia',
    patterns: [/\bwikipedia\b/i, /\bwiki\b/i],
  },
  {
    id: 'bing',
    patterns: [/\bbing\b/i],
  },
  {
    id: 'google',
    patterns: [/\bgoogle\b/i, /గూగుల్/, /गूगल/],
  },
];

const OPEN_VERBS_ANYWHERE =
  /(open|launch|start|go to|visit|show|kholo|khol|karo|cheyyi|chey|teruvu|తెరువు|ఓపెన్|खोलो|चलाओ)/i;

const DESKTOP_FOLDERS: {
  rx: RegExp;
  folderName: 'file_manager' | 'downloads' | 'documents' | 'desktop';
  label: string;
}[] = [
  { rx: /\b(file\s*manager|file\s*explorer|explorer|this\s*pc)\b/i, folderName: 'file_manager', label: 'File Manager' },
  { rx: /\bdownloads\b/i, folderName: 'downloads', label: 'Downloads folder' },
  { rx: /\bdocuments\b/i, folderName: 'documents', label: 'Documents folder' },
  { rx: /\bdesktop\b/i, folderName: 'desktop', label: 'Desktop folder' },
];

const DESKTOP_APPS: { rx: RegExp; appName: string; normalizedId: string }[] = [
  { rx: /\b(vs\s*code|visual\s*studio\s*code)\b/i, appName: 'VS Code', normalizedId: 'vscode' },
  { rx: /\bnotepad\b/i, appName: 'Notepad', normalizedId: 'notepad' },
  { rx: /\bcalculator\b/i, appName: 'Calculator', normalizedId: 'calculator' },
  { rx: /\b(word|ms\s*word)\b/i, appName: 'Microsoft Word', normalizedId: 'word' },
  { rx: /\b(excel|ms\s*excel)\b/i, appName: 'Microsoft Excel', normalizedId: 'excel' },
  { rx: /\b(powerpoint|ms\s*powerpoint)\b/i, appName: 'PowerPoint', normalizedId: 'powerpoint' },
  { rx: /\b(cmd|command\s*prompt|terminal|powershell)\b/i, appName: 'Terminal', normalizedId: 'terminal' },
];

export function resolveClarificationReply(
  replyText: string,
  pending: PendingClarificationIntent
): ParsedCommand | null {
  if (pending.expiresAt && Date.now() > pending.expiresAt) {
    return null;
  }

  const clean = stripConversationalFillers(normalizeCommandText(replyText));
  if (!clean) return null;
  const lower = clean.toLowerCase();

  if (/^(no|nope|cancel|never\s*mind|nothing)$/i.test(lower)) {
    return {
      category: 'stop_cancel',
      rawText: replyText,
      normalizedText: clean,
    };
  }

  if (/^(repeat|say\s+that\s+again)$/i.test(lower)) {
    return {
      category: 'local_task',
      rawText: replyText,
      normalizedText: clean,
      action: 'repeat_last',
    };
  }

  if (/^(change\s+topic|different\s+topic|something\s+else)$/i.test(lower)) {
    return {
      category: 'local_task',
      rawText: replyText,
      normalizedText: clean,
      action: 'change_topic',
    };
  }

  switch (pending.kind) {
    case 'open_app':
      return parseVoiceOrTextCommand(`open ${clean}`);
    case 'youtube_watch':
      return {
        category: 'web_search',
        rawText: replyText,
        normalizedText: clean,
        provider: 'youtube',
        query: clean,
      };
    case 'music_source_choice': {
      if (/\b(local|library|personal|my\s+music|device|offline|files?)\b/i.test(lower)) {
        return {
          category: 'media_control',
          rawText: replyText,
          normalizedText: clean,
          media: { action: 'play_my_music', query: 'local_confirmed' },
        };
      }
      return {
        category: 'web_search',
        rawText: replyText,
        normalizedText: clean,
        provider: 'youtube',
        query: /\b(online|youtube|web|search)\b/i.test(lower) ? 'trending music' : clean,
      };
    }
    case 'local_track_pick':
      return {
        category: 'media_control',
        rawText: replyText,
        normalizedText: clean,
        media: {
          action: 'play_local_track',
          query: clean,
        },
      };
    case 'reminder_time': {
      const title = pending.subject || 'Reminder';
      const combined = parseNaturalReminder(`Remind me to ${title} ${clean}`);
      if (!combined || !combined.valid) {
        return {
          category: 'clarification_needed',
          rawText: replyText,
          normalizedText: clean,
          clarification: {
            kind: 'reminder_time',
            subject: title,
            prompt: combined?.clarificationPrompt || 'Please say a time like "tomorrow at 10 AM" or "in 10 minutes".',
          },
        };
      }
      return {
        category: 'clarification_needed',
        rawText: replyText,
        normalizedText: clean,
        clarification: {
          kind: 'reminder_confirm',
          subject: combined.title,
          dueAtIso: combined.dueAtIso,
          deadline: combined.deadline,
          startTime: combined.startTime,
          recurrence: combined.recurrence,
          recurrenceWeekday: combined.recurrenceWeekday,
          prompt: `Shall I save this reminder: "${combined.title}" for ${combined.deadline} at ${combined.startTime}?`,
        },
      };
    }
    case 'reminder_confirm': {
      if (/^(yes|yeah|yep|sure|ok|okay|save|confirm|haan|avunu)$/i.test(lower)) {
        return {
          category: 'local_task',
          rawText: replyText,
          normalizedText: clean,
          action: 'create_reminder',
          reminderTitle: pending.subject || 'Reminder',
          dueAtIso: pending.dueAtIso,
          deadline: pending.deadline,
          startTime: pending.startTime,
          recurrence: pending.recurrence,
          recurrenceWeekday: pending.recurrenceWeekday,
        };
      }
      // Allow correction like "Tomorrow at 11 AM"
      const corrected = parseNaturalReminder(`Remind me to ${pending.subject || 'Task'} ${clean}`);
      if (corrected?.valid) {
        return {
          category: 'clarification_needed',
          rawText: replyText,
          normalizedText: clean,
          clarification: {
            kind: 'reminder_confirm',
            subject: corrected.title,
            dueAtIso: corrected.dueAtIso,
            deadline: corrected.deadline,
            startTime: corrected.startTime,
            recurrence: corrected.recurrence,
            recurrenceWeekday: corrected.recurrenceWeekday,
            prompt: `Updated! Shall I save "${corrected.title}" for ${corrected.deadline} at ${corrected.startTime}?`,
          },
        };
      }
      return {
        category: 'stop_cancel',
        rawText: replyText,
        normalizedText: clean,
      };
    }
    case 'search_query':
      return {
        category: 'web_search',
        rawText: replyText,
        normalizedText: clean,
        provider: 'google',
        query: clean,
      };
    case 'news_topic':
      return {
        category: 'web_search',
        rawText: replyText,
        normalizedText: clean,
        provider: 'google_news',
        query: clean.replace(/\bnews\b/gi, '').trim() || clean,
      };
    case 'cricket_type': {
      if (/\b(video|videos|highlight|highlights|watch)\b/i.test(lower)) {
        return {
          category: 'web_search',
          rawText: replyText,
          normalizedText: clean,
          provider: 'youtube',
          query: 'cricket highlights',
        };
      }
      if (/\b(news|headline|headlines|article)\b/i.test(lower)) {
        return {
          category: 'web_search',
          rawText: replyText,
          normalizedText: clean,
          provider: 'google_news',
          query: 'cricket',
        };
      }
      return {
        category: 'web_search',
        rawText: replyText,
        normalizedText: clean,
        provider: 'google',
        query: /\bscore\b/i.test(lower) ? `cricket ${clean}` : 'live cricket scores',
      };
    }
    case 'unknown_app_search': {
      if (/^(yes|yeah|yep|sure|ok|okay|please|search|go ahead)$/i.test(lower)) {
        const subject = pending.subject || clean;
        return {
          category: 'web_search',
          rawText: replyText,
          normalizedText: clean,
          provider: 'google',
          query: subject,
        };
      }
      return null;
    }
    default:
      return null;
  }
}

export function parseVoiceOrTextCommand(rawText: string): ParsedCommand {
  // Priority 1: Stop or Cancel (before wake stripping)
  const rawTrimmed = rawText.trim().replace(/[.!?।]+$/g, '').trim();
  const normalizedBase = normalizeCommandText(rawText);
  const normalized = stripConversationalFillers(normalizedBase);
  const lower = normalized.toLowerCase();

  if (/\b(cancel\s+(?:my\s+)?last\s+reminder|delete\s+(?:my\s+)?last\s+reminder)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'cancel_last_reminder',
    };
  }

  if (STOP_PATTERNS.some((rx) => rx.test(rawTrimmed) || rx.test(normalized))) {
    return { category: 'stop_cancel', rawText, normalizedText: normalized };
  }

  // Priority 2: Standalone Wake Phrase (Branch A)
  const wake = matchWakePhrase(rawText);
  if (wake.matched && wake.isStandalone) {
    return {
      category: 'standalone_wake',
      rawText,
      normalizedText: '',
    };
  }

  if (!normalized) {
    return {
      category: 'standalone_wake',
      rawText,
      normalizedText: '',
    };
  }

  // Repeat / Change Topic
  if (/^(repeat|repeat\s+that|say\s+that\s+again)$/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'repeat_last',
    };
  }
  if (/^(change\s+topic|different\s+topic)$/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'change_topic',
    };
  }

  // Priority 3: Clarification for incomplete requests
  if (
    /\b(open\s+agent\s*x\s*vision|open\s+vision|agent\s*x\s*vision|read\s+this\s+screenshot|read\s+this\s+document|check\s+this\s+image\s+for\s+scams|ee\s+message\s+chaduvu|yeh\s+message\s+padho)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'vision',
    };
  }

  if (/\b(check\s+my\s+screen|share\s+screen|read\s+my\s+screen)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'vision_screen',
    };
  }

  if (/\b(open\s+camera|use\s+camera|start\s+camera)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'vision_camera',
    };
  }

  if (
    /\b(set\s+my\s+medicine\s+reminder|add\s+medicine\s+reminder|medicine\s+reminder|tablet\s+reminder|remind\s+me\s+to\s+refill\s+this\s+medicine)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'medi_lens_reminder',
    };
  }

  if (
    /\b(scan\s+my\s+medicine|scan\s+medicine|scan\s+this\s+tablet)\b/i.test(lower)
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'medi_lens_scan',
    };
  }

  if (
    /\b(open\s+medi\s*lens|medi\s*lens|what\s+is\s+this\s+medicine(?:\s+used\s+for)?|check\s+this\s+tablet|check\s+the\s+expiry\s+date|when\s+does\s+this\s+medicine\s+expire|where\s+can\s+i\s+buy\s+this\s+medicine|find\s+nearby\s+(?:medical\s+stores|pharmacies)|check\s+this\s+medicine\s+online|read\s+the\s+side\s+effects|read\s+this\s+information\s+slowly|ee\s+tablet\s+enduku\s+vadataru|ee\s+medicine\s+gurinchi\s+cheppu|yeh\s+dawa\s+kis\s+kaam\s+aati\s+hai)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'medi_lens',
    };
  }

  if (/\b(minimi[sz]e\s+agent\s*x|hide\s+agent\s*x|minimi[sz]e\s+window)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'minimize_agentx' };
  }

  if (/\b(switch\s+(?:to\s+)?student\s+mode|enable\s+student\s+mode)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'family_student' };
  }
  if (/\b(switch\s+(?:to\s+)?parent\s+mode|enable\s+parent\s+mode)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'family_parent' };
  }
  if (/\b(switch\s+(?:to\s+)?senior\s+mode|enable\s+senior\s+mode)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'family_senior' };
  }
  if (/\b(switch\s+(?:to\s+)?professional\s+mode|enable\s+professional\s+mode)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'family_professional' };
  }
  if (/\b(switch\s+(?:back\s+to\s+|to\s+)?general\s+mode|enable\s+general\s+mode)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'family_general' };
  }
  if (/\b(make\s+(?:the\s+)?text\s+bigger|larger\s+text|big\s+text)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'accessibility_large_text' };
  }
  if (/\b(speak\s+slowly|slow\s+speech|slower\s+speech)\b/i.test(lower)) {
    return { category: 'app_navigation', rawText, normalizedText: normalized, specialTarget: 'accessibility_slow_speech' };
  }

  if (/\b(open|show)\s+daily\s*assistant\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'daily_assistant',
    };
  }

  if (
    /\b(what'?s\s+my\s+schedule\s+today|what\s+are\s+my\s+pending\s+tasks|what\s+should\s+i\s+do\s+today|give\s+me\s+today'?s\s+briefing|today'?s\s+briefing|daily\s+briefing|what\s+should\s+i\s+do\s+next)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'daily_briefing',
    };
  }

  if (
    /\b(is\s+this\s+spam|check\s+this\s+message|check\s+this\s+link|is\s+this\s+link\s+safe|is\s+this\s+a\s+scam|explain\s+this\s+message|ee\s+message\s+genuine\s+aa|kya\s+yeh\s+fraud\s+hai|check\s+for\s+scams|open\s+scam\s*guard|scam\s*guard)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'scam_guard',
    };
  }

  if (/^(open|launch|open\s+app|open\s+website)$/i.test(lower)) {
    return {
      category: 'clarification_needed',
      rawText,
      normalizedText: normalized,
      clarification: {
        kind: 'open_app',
        prompt: 'Which application or website should I open?',
      },
    };
  }

  if (/^(search|search\s+for|search\s+something|google\s+search)$/i.test(lower)) {
    return {
      category: 'clarification_needed',
      rawText,
      normalizedText: normalized,
      clarification: {
        kind: 'search_query',
        prompt: 'What would you like me to search for?',
      },
    };
  }

  if (
    /^(news|show\s+me\s+news|tell\s+me\s+(?:today'?s\s+)?news|get\s+me\s+(?:today'?s\s+)?news|today'?s\s+news|latest\s+news)$/i.test(
      lower
    )
  ) {
    return {
      category: 'clarification_needed',
      rawText,
      normalizedText: normalized,
      clarification: {
        kind: 'news_topic',
        prompt: 'Which topic are you interested in?',
      },
    };
  }

  if (/^(cricket|show\s+me\s+cricket)$/i.test(lower)) {
    return {
      category: 'clarification_needed',
      rawText,
      normalizedText: normalized,
      clarification: {
        kind: 'cricket_type',
        prompt: 'Would you like live scores, latest news or videos?',
      },
    };
  }

  // Desktop Companion Preparation (Folders, Desktop Apps, File Search)
  if (OPEN_VERBS_ANYWHERE.test(normalized)) {
    for (const folder of DESKTOP_FOLDERS) {
      if (folder.rx.test(normalized)) {
        return {
          category: 'desktop_action',
          rawText,
          normalizedText: normalized,
          displayLabel: folder.label,
          request: {
            type: 'folder_open',
            folderName: folder.folderName,
            requestedAt: new Date().toISOString(),
          },
        };
      }
    }

    for (const app of DESKTOP_APPS) {
      if (app.rx.test(normalized)) {
        return {
          category: 'desktop_action',
          rawText,
          normalizedText: normalized,
          displayLabel: app.appName,
          request: {
            type: 'application_launch',
            appName: app.appName,
            normalizedId: app.normalizedId,
            requestedAt: new Date().toISOString(),
          },
        };
      }
    }
  }

  const findFileMatch = normalized.match(
    /^(?:find|locate)\s+(?:my\s+)?(.+?\.(?:pdf|docx?|xlsx?|pptx?|txt)|.+?\s+(?:pdf|file|document|assignment))$/i
  );
  if (findFileMatch?.[1]) {
    const q = findFileMatch[1].trim();
    const extMatch = q.match(/\.(pdf|docx?|xlsx?|pptx?|txt)$/i);
    return {
      category: 'desktop_action',
      rawText,
      normalizedText: normalized,
      displayLabel: `file "${q}"`,
      request: {
        type: 'file_search',
        query: q,
        fileExtension: extMatch?.[1]?.toLowerCase(),
        requestedAt: new Date().toISOString(),
      },
    };
  }

  // Media Center & Playback Controls
  const ytIdFromRaw = parseYouTubeVideoId(normalized);
  if (ytIdFromRaw && /^https?:\/\//i.test(normalized)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'play_youtube_url', query: normalized },
    };
  }

  if (/\b(open|show|launch)\s+media\s*center\b/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'open_media_center' },
    };
  }

  if (
    /^(?:i\s+want\s+to\s+listen\s+to\s+music|listen\s+to\s+music|play\s+music|play\s+some\s+music)$/i.test(
      lower
    )
  ) {
    return {
      category: 'clarification_needed',
      rawText,
      normalizedText: normalized,
      clarification: {
        kind: 'music_source_choice',
        prompt: 'Would you like to search online or play something from your personal library?',
      },
    };
  }

  if (
    /^(?:play\s+my\s+music|open\s+my\s+music|play\s+(?:from\s+)?my\s+(?:personal\s+)?library)$/i.test(
      lower
    )
  ) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'play_my_music' },
    };
  }

  const explicitLocalMatch = normalized.match(
    /^play\s+(?:my\s+(?:local\s+)?(?:song|track)|from\s+(?:my\s+)?library)\s+(.+)$/i
  );
  if (explicitLocalMatch?.[1]) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'play_local_track', query: explicitLocalMatch[1].trim() },
    };
  }

  if (/^(?:pause|pause\s+music|pause\s+video|pause\s+playback)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'pause' },
    };
  }

  if (/^(?:resume|resume\s+music|resume\s+video|continue\s+playing)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'resume' },
    };
  }

  if (/^(?:stop\s+music|stop\s+video|stop\s+playback|stop\s+media)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'stop' },
    };
  }

  if (/^(?:play\s+next|next\s+song|next\s+track|next\s+music)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'next' },
    };
  }

  if (/^(?:play\s+previous|previous\s+song|previous\s+track|prev\s+song)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'previous' },
    };
  }

  if (/^(?:seek\s+forward|skip\s+forward|fast\s+forward)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'seek_forward' },
    };
  }

  if (/^(?:seek\s+backward|skip\s+backward|rewind)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'seek_backward' },
    };
  }

  if (/^(?:increase\s+volume|volume\s+up|louder)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'volume_up' },
    };
  }

  if (/^(?:decrease\s+volume|volume\s+down|quieter|lower\s+volume)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'volume_down' },
    };
  }

  if (/^(?:mute|mute\s+audio|mute\s+media|mute\s+music)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'mute' },
    };
  }

  if (/^(?:unmute|unmute\s+audio|unmute\s+media)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'unmute' },
    };
  }

  if (/^(?:repeat\s+song|repeat\s+track|toggle\s+repeat)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'toggle_repeat' },
    };
  }

  if (/^(?:shuffle|shuffle\s+music|shuffle\s+songs|toggle\s+shuffle)$/i.test(lower)) {
    return {
      category: 'media_control',
      rawText,
      normalizedText: normalized,
      media: { action: 'toggle_shuffle' },
    };
  }

  // General "Play <song / video / topic>" routes to online YouTube search (never local upload UI)
  const playOnlineMatch = normalized.match(/^play\s+(.+)$/i);
  if (playOnlineMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'youtube',
      query: playOnlineMatch[1].replace(/\s+on\s+youtube$/i, '').trim(),
    };
  }

  // Multi-step YouTube: "Open YouTube and play the first Python tutorial"
  const multiStepYtMatch = normalized.match(
    /^(?:open|go\s+to|launch)\s+youtube\s+(?:and|,)\s+(?:search|find|play|watch)\s+(?:the\s+)?(?:(first|1st|second|2nd|third|3rd|top)\s+)?(.+?)(?:\s+video)?$/i
  );
  if (multiStepYtMatch?.[2]) {
    const ord = (multiStepYtMatch[1] ?? '').toLowerCase();
    const pos =
      ord === 'second' || ord === '2nd'
        ? 2
        : ord === 'third' || ord === '3rd'
        ? 3
        : 1;
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'youtube',
      query: multiStepYtMatch[2].trim(),
      position: pos,
    };
  }

  // Priority 4B: Deterministic Allowlisted Web App Launch (before search & AI fallback)
  if (
    OPEN_VERBS_ANYWHERE.test(normalized) &&
    !/^(?:search|find|play|watch)\s+.+\s+(?:on|in)\s+(?:youtube|google|maps|wikipedia|bing)\b/i.test(
      normalized
    )
  ) {
    for (const entry of APP_KEYWORDS) {
      if (entry.patterns.some((p) => p.test(normalized))) {
        return {
          category: 'app_launch',
          rawText,
          normalizedText: normalized,
          appId: entry.id,
        };
      }
    }
  }

  // Priority 5A: Explicit Video / YouTube Search
  const ytSearchMatch =
    normalized.match(/^(?:search|find|play|watch|show)\s+(.+?)\s+(?:on\s+youtube|videos?)$/i) ||
    normalized.match(/^(?:search\s+youtube\s+for|youtube\s+search\s+for)\s+(.+)$/i) ||
    normalized.match(/^(?:search\s+for|find)\s+(.+?\b(?:songs?|music|videos?|tutorials?))$/i) ||
    normalized.match(/^watch\s+(.+)$/i) ||
    normalized.match(/^youtube\s+(?:lo|par|pe|search)\s+(.+?)(?:\s+(?:search|khojo|vetuku|cheyyi))?$/i);
  if (ytSearchMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'youtube',
      query: ytSearchMatch[1].trim(),
    };
  }

  // Location / Maps Search
  const mapsSearchMatch =
    normalized.match(/^(?:search|find|show)\s+(.+?)\s+(?:on|in)\s+(?:google\s+)?maps$/i) ||
    normalized.match(/^(?:find|show)\s+(nearby\s+.+)$/i);
  if (mapsSearchMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'google_maps',
      query: mapsSearchMatch[1].trim(),
    };
  }

  // Wikipedia / Bing Search
  const wikiSearchMatch =
    normalized.match(/^(?:search|look\s+up)\s+(.+?)\s+on\s+wikipedia$/i) ||
    normalized.match(/^wikipedia\s+(.+)$/i);
  if (wikiSearchMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'wikipedia',
      query: wikiSearchMatch[1].trim(),
    };
  }

  const bingSearchMatch = normalized.match(/^search\s+(.+?)\s+on\s+bing$/i);
  if (bingSearchMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'bing',
      query: bingSearchMatch[1].trim(),
    };
  }

  // News Search (flexible natural phrases, Telugu/Hindi transliteration)
  if (/\b(news|headlines?)\b/i.test(lower)) {
    const topic = normalized
      .replace(
        /^(?:get\s+me|show\s+me|tell\s+me|find|search|what'?s\s+happening\s+in)\s+/i,
        ''
      )
      .replace(/\b(?:the|today'?s|latest|aaj\s+ka)\b/gi, '')
      .replace(/\b(?:news\s+of|news\s+about|news|headlines?)\b/gi, '')
      .replace(/\b(?:cheppu|batao|dikhao|chupinchu)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (topic) {
      return {
        category: 'web_search',
        rawText,
        normalizedText: normalized,
        provider: 'google_news',
        query: topic,
      };
    }
  }

  const happeningMatch = normalized.match(
    /^(?:what'?s|what\s+is)\s+happening\s+(?:in|with)\s+(.+)$/i
  );
  if (happeningMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'google_news',
      query: happeningMatch[1].trim(),
    };
  }

  // General Google Search (explicit "search/find" or Telugu/Hindi transliteration)
  const googleSearchMatch =
    normalized.match(/^(?:search|google|find)\s+(?:for\s+)?(.+?)(?:\s+on\s+google)?$/i) ||
    normalized.match(/^(.+?)\s+(?:search\s+cheyyi|search\s+karo|khojo|vetuku)$/i) ||
    normalized.match(/^google\s+(?:lo|par|pe)\s+(.+?)\s+(?:search|khojo)$/i);
  if (googleSearchMatch?.[1]) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'google',
      query: googleSearchMatch[1].trim(),
    };
  }

  // Natural real-time web queries (IPL updates, gold rate, restaurants, weather, AI updates, etc.)
  if (
    /\b(latest\s+ipl|ipl\s+updates|ipl\s+score|gold\s+price|gold\s+rate|silver\s+rate|restaurants?\s+in|weather\s+in|stock\s+price|problem\s+statements?|latest\s+ai\s+updates)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'web_search',
      rawText,
      normalizedText: normalized,
      provider: 'google',
      query: normalized,
    };
  }

  // Priority 6: Natural Language Reminder, Alarm & Timer Commands
  const parsedReminder = parseNaturalReminder(normalized);
  if (parsedReminder) {
    if (!parsedReminder.valid && parsedReminder.clarificationPrompt) {
      return {
        category: 'clarification_needed',
        rawText,
        normalizedText: normalized,
        clarification: {
          kind: 'reminder_time',
          subject: parsedReminder.title,
          recurrence: parsedReminder.recurrence,
          recurrenceWeekday: parsedReminder.recurrenceWeekday,
          prompt: parsedReminder.clarificationPrompt,
        },
      };
    }

    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'create_reminder',
      reminderTitle: parsedReminder.title,
      delaySeconds: parsedReminder.delaySeconds,
      isTestSeconds: parsedReminder.isRelativeSeconds,
      dueAtIso: parsedReminder.dueAtIso,
      deadline: parsedReminder.deadline,
      startTime: parsedReminder.startTime,
      recurrence: parsedReminder.recurrence,
      recurrenceWeekday: parsedReminder.recurrenceWeekday,
    };
  }

  if (/\b(show\s+my\s+tasks|show\s+my\s+reminders|my\s+tasks|my\s+reminders|list\s+tasks)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'show_tasks',
    };
  }

  if (/\b(mark\s+it\s+as\s+completed|complete\s+(?:my\s+)?last\s+reminder|mark\s+reminder\s+done)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'complete_last_reminder',
    };
  }

  if (/\b(move\s+it\s+to\s+tomorrow|reschedule\s+(?:it|my\s+last\s+reminder)\s+to\s+tomorrow)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'move_last_reminder_tomorrow',
    };
  }

  if (/\b(cancel\s+(?:my\s+)?last\s+reminder|delete\s+(?:my\s+)?last\s+reminder)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'cancel_last_reminder',
    };
  }

  const smartParsed = parseSmartReminderExpression(rawText);
  if (smartParsed.matched && /\b(after\s+one\s+week|within\s+seven\s+days|fifth\s+of\s+every\s+month|every\s+month|minutes?\s+before)\b/i.test(lower)) {
    if (smartParsed.needsTimeClarification && smartParsed.clarificationPrompt) {
      return {
        category: 'clarification_needed',
        rawText,
        normalizedText: normalized,
        clarification: {
          kind: 'reminder_time',
          subject: smartParsed.title,
          recurrence: smartParsed.recurrence === 'monthly' ? 'none' : smartParsed.recurrence,
          recurrenceWeekday: smartParsed.recurrenceWeekday,
          prompt: smartParsed.clarificationPrompt,
        },
      };
    }
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'create_reminder',
      reminderTitle: smartParsed.title,
      delaySeconds: smartParsed.delaySeconds,
      dueAtIso: smartParsed.dueAtIso,
      deadline: smartParsed.deadline,
      startTime: smartParsed.startTime,
      recurrence: smartParsed.recurrence,
      recurrenceWeekday: smartParsed.recurrenceWeekday,
    };
  }

  if (/\b(plan\s+my\s+day)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'open_plan_my_day',
    };
  }

  if (/\b(study\s+planner|student\s+autopilot)\b/i.test(lower)) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'open_study_planner',
    };
  }

  const focusMatch = normalized.match(
    /(?:start|begin)\s+(?:a\s+)?(\d+)?[-\s]*(?:minute|min)?\s*focus\s*timer/i
  );
  if (focusMatch) {
    const mins = focusMatch[1] ? Number(focusMatch[1]) : 25;
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'start_focus_timer',
      focusMinutes: mins > 0 && mins <= 120 ? mins : 25,
    };
  }

  if (
    /^(what\s+time\s+is\s+it|what'?s?\s+(?:is\s+)?the\s+time|tell\s+me\s+the\s+time|current\s+time|time\s+please)$/i.test(
      lower
    )
  ) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'tell_time',
    };
  }

  if (
    /^(what\s+is\s+today'?s\s+date|today'?s\s+date|what\s+date\s+is\s+it)$/i.test(lower)
  ) {
    return {
      category: 'local_task',
      rawText,
      normalizedText: normalized,
      action: 'tell_date',
    };
  }

  // Priority 7: Navigation, Scam Guard, & Robot Movement Commands
  if (
    /\b(is\s+this\s+spam|check\s+this\s+message|check\s+this\s+link|is\s+this\s+link\s+safe|is\s+this\s+a\s+scam|explain\s+this\s+message|ee\s+message\s+genuine\s+aa|kya\s+yeh\s+fraud\s+hai|check\s+for\s+scams|scam\s*guard)\b/i.test(
      lower
    )
  ) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'scam_guard',
    };
  }
  if (/\b(easy\s*mode)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'easy_mode_on',
    };
  }
  if (/\b(agent\s*x\s*live|live\s*mode)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'live',
    };
  }
  if (/\b(classic\s*mode)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'classic',
    };
  }
  if (/\b(studio\s*mode|virtual\s*room)\b/i.test(lower)) {
    return {
      category: 'app_navigation',
      rawText,
      normalizedText: normalized,
      specialTarget: 'studio',
    };
  }

  if (/\b(follow\s*me|follow\s*mode|follow\s*(my\s*)?cursor)\b/i.test(lower)) {
    return {
      category: 'robot_movement',
      rawText,
      normalizedText: normalized,
      action: 'set_mode',
      mode: 'follow-me',
    };
  }
  if (/\b(calm\s*mode|stay\s*still|stop\s*moving|stop\s*roaming)\b/i.test(lower)) {
    return {
      category: 'robot_movement',
      rawText,
      normalizedText: normalized,
      action: 'set_mode',
      mode: 'calm',
    };
  }
  if (/\b(playful\s*mode)\b/i.test(lower)) {
    return {
      category: 'robot_movement',
      rawText,
      normalizedText: normalized,
      action: 'set_mode',
      mode: 'playful',
    };
  }
  if (/\b(free\s*roam|roam\s*around)\b/i.test(lower)) {
    return {
      category: 'robot_movement',
      rawText,
      normalizedText: normalized,
      action: 'set_mode',
      mode: 'free-roam',
    };
  }
  if (/\b(reset\s*position|come\s*back|come\s*here)\b/i.test(lower)) {
    return {
      category: 'robot_movement',
      rawText,
      normalizedText: normalized,
      action: 'reset_position',
    };
  }

  // Internal Navigation Sections
  if (OPEN_VERBS_ANYWHERE.test(normalized)) {
    if (/\bmemory\b/i.test(lower)) {
      return {
        category: 'app_navigation',
        rawText,
        normalizedText: normalized,
        targetNav: 'memory',
      };
    }
    if (/\bsettings\b/i.test(lower)) {
      return {
        category: 'app_navigation',
        rawText,
        normalizedText: normalized,
        targetNav: 'settings',
      };
    }
    if (/\b(mission\s*control|agent\s*workspace)\b/i.test(lower)) {
      return {
        category: 'app_navigation',
        rawText,
        normalizedText: normalized,
        targetNav: 'agent-workspace',
      };
    }
    if (/\btask\s*history\b/i.test(lower)) {
      return {
        category: 'app_navigation',
        rawText,
        normalizedText: normalized,
        targetNav: 'task-history',
      };
    }
  }

  // Priority 4: Verified Web Application Launcher + Public Domain Launcher + Unknown App Clarification
  if (OPEN_VERBS_ANYWHERE.test(normalized)) {
    for (const entry of APP_KEYWORDS) {
      if (entry.patterns.some((p) => p.test(normalized))) {
        return {
          category: 'app_launch',
          rawText,
          normalizedText: normalized,
          appId: entry.id,
        };
      }
    }

    const targetMatch = normalized.match(
      /^(?:open|launch|start|go to|visit|show)\s+(.+)$/i
    );
    const candidate = targetMatch?.[1]
      ?.replace(/\s+(?:website|site|app|application)$/i, '')
      .trim();

    if (candidate) {
      const validUrl = validatePublicHttpsUrl(candidate);
      if (validUrl) {
        return {
          category: 'app_launch',
          rawText,
          normalizedText: normalized,
          appId: 'custom_domain',
          customUrl: validUrl,
          customLabel: new URL(validUrl).hostname,
        };
      }

      return {
        category: 'clarification_needed',
        rawText,
        normalizedText: normalized,
        clarification: {
          kind: 'unknown_app_search',
          subject: candidate,
          prompt: `Would you like me to search Google for ${candidate}?`,
        },
      };
    }
  }

  // Priority 8: Offer online search for unsupported knowledge questions
  return { category: 'ai_fallback', rawText, normalizedText: normalized };
}
