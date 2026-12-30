import type { MovementMode, NavSectionId, PreferredLanguage } from './agentx';
import type { TaskRecurrence } from './autopilot';
import type { MediaControlCommand } from './media';

export type SpeechLocale = 'en-IN' | 'te-IN' | 'hi-IN';

export const LANGUAGE_TO_LOCALE: Record<PreferredLanguage, SpeechLocale> = {
  en: 'en-IN',
  te: 'te-IN',
  hi: 'hi-IN',
};

export const LOCALE_LABELS: Record<SpeechLocale, string> = {
  'en-IN': 'English (India)',
  'te-IN': 'తెలుగు (Telugu)',
  'hi-IN': 'हिन्दी (Hindi)',
};

export type CommandCategory =
  | 'stop_cancel'
  | 'standalone_wake'
  | 'media_control'
  | 'app_launch'
  | 'web_search'
  | 'clarification_needed'
  | 'desktop_action'
  | 'robot_movement'
  | 'local_task'
  | 'app_navigation'
  | 'ai_fallback';

export type SupportedAppId =
  | 'whatsapp'
  | 'youtube'
  | 'gmail'
  | 'google'
  | 'google_maps'
  | 'google_calendar'
  | 'google_drive'
  | 'google_meet'
  | 'amazon'
  | 'flipkart'
  | 'linkedin'
  | 'instagram'
  | 'chatgpt'
  | 'github'
  | 'canva'
  | 'netflix'
  | 'spotify'
  | 'wikipedia'
  | 'bing'
  | 'custom_domain';

export type SearchProvider =
  | 'google'
  | 'google_news'
  | 'youtube'
  | 'google_maps'
  | 'wikipedia'
  | 'bing';

export interface AppLaunchResult {
  appId: SupportedAppId;
  label: string;
  url: string;
  confirmed: boolean;
  popupBlocked: boolean;
}

export interface SearchLaunchResult {
  provider: SearchProvider;
  label: string;
  query: string;
  url: string;
  confirmed: boolean;
  popupBlocked: boolean;
  position?: number;
}

export interface PendingReminderDraft {
  id: string;
  title: string;
  delaySeconds: number;
  isTestSeconds: boolean;
  scheduledTime: string;
  deadline: string;
}

export type ClarificationKind =
  | 'open_app'
  | 'search_query'
  | 'news_topic'
  | 'cricket_type'
  | 'youtube_watch'
  | 'music_source_choice'
  | 'local_track_pick'
  | 'reminder_time'
  | 'reminder_confirm'
  | 'unknown_app_search';

export interface PendingClarificationIntent {
  kind: ClarificationKind;
  prompt: string;
  subject?: string;
  dueAtIso?: string;
  deadline?: string;
  startTime?: string;
  recurrence?: TaskRecurrence;
  recurrenceWeekday?: number;
  expiresAt?: number;
}

export type SmartWorkspaceCategory =
  | 'web_search'
  | 'video_search'
  | 'news'
  | 'study_assistant';

export interface SmartWorkspaceState {
  category: SmartWorkspaceCategory;
  title: string;
  query?: string;
  provider?: SearchProvider;
  url?: string;
  note?: string;
}
export interface VoicePreferences {
  selectedVoiceURI: string;
  voiceByLocale: Partial<Record<SpeechLocale, string>>;
  volume: number;
}

// === Future Universal Desktop Companion Interfaces ===

export interface InstalledApplication {
  id: string;
  name: string;
  executablePath?: string;
  aliases: string[];
  platform: 'windows';
}

export interface ApplicationLaunchRequest {
  type: 'application_launch';
  appName: string;
  normalizedId?: string;
  requestedAt: string;
}

export interface FileSearchRequest {
  type: 'file_search';
  query: string;
  fileExtension?: string;
  requestedAt: string;
}

export interface FolderOpenRequest {
  type: 'folder_open';
  folderName: 'file_manager' | 'downloads' | 'documents' | 'desktop' | 'custom';
  requestedAt: string;
}

export interface WebSearchRequest {
  type: 'web_search';
  provider: SearchProvider;
  query: string;
  requestedAt: string;
}

export interface NewsSearchRequest {
  type: 'news_search';
  topic: string;
  category?: 'national' | 'international' | 'sports' | 'technology' | 'general';
  requestedAt: string;
}

export type DesktopActionPayload =
  | ApplicationLaunchRequest
  | FileSearchRequest
  | FolderOpenRequest;

export type ParsedCommand =
  | {
      category: 'stop_cancel';
      rawText: string;
      normalizedText: string;
    }
  | {
      category: 'standalone_wake';
      rawText: string;
      normalizedText: string;
    }
  | {
      category: 'media_control';
      rawText: string;
      normalizedText: string;
      media: MediaControlCommand;
    }
  | {
      category: 'app_launch';
      rawText: string;
      normalizedText: string;
      appId: SupportedAppId;
      searchQuery?: string;
      customUrl?: string;
      customLabel?: string;
    }
  | {
      category: 'web_search';
      rawText: string;
      normalizedText: string;
      provider: SearchProvider;
      query: string;
      position?: number;
    }
  | {
      category: 'clarification_needed';
      rawText: string;
      normalizedText: string;
      clarification: PendingClarificationIntent;
    }
  | {
      category: 'desktop_action';
      rawText: string;
      normalizedText: string;
      request: DesktopActionPayload;
      displayLabel: string;
    }
  | {
      category: 'robot_movement';
      rawText: string;
      normalizedText: string;
      action: 'set_mode' | 'reset_position';
      mode?: MovementMode;
    }
  | {
      category: 'local_task';
      rawText: string;
      normalizedText: string;
      action:
        | 'create_reminder'
        | 'show_tasks'
        | 'complete_last_reminder'
        | 'move_last_reminder_tomorrow'
        | 'cancel_last_reminder'
        | 'daily_briefing'
        | 'open_plan_my_day'
        | 'open_study_planner'
        | 'start_focus_timer'
        | 'tell_time'
        | 'tell_date'
        | 'repeat_last'
        | 'change_topic';
      reminderTitle?: string;
      delaySeconds?: number;
      isTestSeconds?: boolean;
      dueAtIso?: string;
      deadline?: string;
      startTime?: string;
      recurrence?: TaskRecurrence;
      recurrenceWeekday?: number;
      focusMinutes?: number;
      errorMessage?: string;
    }
  | {
      category: 'app_navigation';
      rawText: string;
      normalizedText: string;
      targetNav?: NavSectionId;
      specialTarget?:
        | 'live'
        | 'studio'
        | 'classic'
        | 'easy_mode_on'
        | 'scam_guard'
        | 'vision'
        | 'vision_screen'
        | 'vision_camera'
        | 'daily_assistant'
        | 'medi_lens'
        | 'medi_lens_scan'
        | 'medi_lens_reminder'
        | 'family_student'
        | 'family_parent'
        | 'family_senior'
        | 'family_professional'
        | 'family_general'
        | 'accessibility_large_text'
        | 'accessibility_slow_speech'
        | 'minimize_agentx';
    }
  | {
      category: 'ai_fallback';
      rawText: string;
      normalizedText: string;
    };

export interface EasyModeSettings {
  enabled: boolean;
  slowerSpeech: boolean;
}
