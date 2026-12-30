import type { MovementMode, NavSectionId } from '../types/agentx';
import type { FamilyProfileId } from '../config/familyProfiles';
import type { TaskRecurrence } from '../types/autopilot';
import type {
  AppLaunchResult,
  DesktopActionPayload,
  PendingClarificationIntent,
  PendingReminderDraft,
  SearchLaunchResult,
} from '../types/commands';
import type { MediLensActionHint } from '../types/mediLens';
import type { MediaControlCommand } from '../types/media';
import { launchAllowlistedApp } from './appLauncher';
import { pickAppLaunchReply } from './wakeVoiceHelper';
import {
  parseVoiceOrTextCommand,
  resolveClarificationReply,
} from './commandParser';
import { launchWebSearch } from './searchService';
import { getLocalDateString } from './planningService';

export interface CommandRouterHandlers {
  pendingClarification: PendingClarificationIntent | null;
  onClearClarification: () => void;
  onAskClarification: (intent: PendingClarificationIntent) => void;
  onSetFollowupContext: (intent: PendingClarificationIntent) => void;
  onStandaloneWake: () => void;
  onStopAll: () => void;
  onRepeatLast: () => void;
  onAppLaunchOutcome: (result: AppLaunchResult) => void;
  onSearchOutcome: (result: SearchLaunchResult) => void;
  onDesktopUnavailable: (payload: DesktopActionPayload, label: string) => void;
  onMediaControl: (media: MediaControlCommand) => void;
  onSetMovementMode: (mode: MovementMode) => void;
  onResetRobotPosition: () => void;
  onProposeReminder: (draft: PendingReminderDraft) => void;
  onShowTasks: () => void;
  onCompleteLastReminder: () => void;
  onMoveLastReminderTomorrow: () => void;
  onCancelLastReminder: () => void;
  onOpenPlanMyDay: () => void;
  onNavigate: (nav: NavSectionId) => void;
  onEnterLive: () => void;
  onSetHomepageStyle: (style: 'virtual-world' | 'classic') => void;
  onEnableEasyMode: () => void;
  onSwitchFamilyProfile?: (profile: FamilyProfileId) => void;
  onSetAccessibilityFlag?: (flag: 'large_text' | 'slow_speech') => void;
  onMinimizeAgentX?: () => void;
  onOpenScamGuard: () => void;
  onOpenVision: (hint?: 'screen' | 'camera' | null) => void;
  onOpenMediLens: (hint?: MediLensActionHint) => void;
  onOpenDailyAssistant: () => void;
  onDailyBriefing: () => void;
  onSaveConfirmedReminder: (parsed: {
    title: string;
    deadline: string;
    startTime: string;
    dueAtIso?: string;
    recurrence?: TaskRecurrence;
    recurrenceWeekday?: number;
  }) => void;
  onSpeakAndNotice: (text: string, isError?: boolean) => void;
  onAiFallback: (cleanText: string) => void;
}

let lastProcessedText = '';
let lastProcessedAt = 0;

export function routeCommand(
  rawText: string,
  handlers: CommandRouterHandlers
): { handledLocally: boolean; deduplicated: boolean } {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { handledLocally: true, deduplicated: false };
  }

  // Prevent duplicate command execution within 1200ms
  const nowMs = Date.now();
  const key = trimmed.toLowerCase();
  if (key === lastProcessedText && nowMs - lastProcessedAt < 1200) {
    return { handledLocally: true, deduplicated: true };
  }
  lastProcessedText = key;
  lastProcessedAt = nowMs;

  const initialParsed = parseVoiceOrTextCommand(trimmed);
  let parsed = initialParsed;

  if (
    initialParsed.category !== 'stop_cancel' &&
    initialParsed.category !== 'standalone_wake' &&
    handlers.pendingClarification
  ) {
    const resolved = resolveClarificationReply(
      trimmed,
      handlers.pendingClarification
    );
    handlers.onClearClarification();
    if (resolved) {
      parsed = resolved;
    }
  }

  switch (parsed.category) {
    case 'stop_cancel': {
      handlers.onClearClarification();
      handlers.onStopAll();
      handlers.onSpeakAndNotice('Stopped.');
      return { handledLocally: true, deduplicated: false };
    }

    case 'standalone_wake': {
      handlers.onStandaloneWake();
      return { handledLocally: true, deduplicated: false };
    }

    case 'clarification_needed': {
      handlers.onAskClarification({
        ...parsed.clarification,
        expiresAt: Date.now() + 60000,
      });
      return { handledLocally: true, deduplicated: false };
    }

    case 'desktop_action': {
      handlers.onDesktopUnavailable(parsed.request, parsed.displayLabel);
      return { handledLocally: true, deduplicated: false };
    }

    case 'media_control': {
      handlers.onMediaControl(parsed.media);
      return { handledLocally: true, deduplicated: false };
    }

    case 'web_search': {
      const searchRes = launchWebSearch(parsed.provider, parsed.query);
      if (parsed.position !== undefined) {
        searchRes.position = parsed.position;
      }
      handlers.onSearchOutcome(searchRes);
      if (parsed.provider === 'google_news') {
        handlers.onSpeakAndNotice(
          `Sure Mava, let me find the latest ${searchRes.query} news.`
        );
      } else if (searchRes.popupBlocked && !searchRes.confirmed) {
        handlers.onSpeakAndNotice(
          `Browser blocked automatic popup for ${searchRes.label}. Use the Open button to view results.`,
          true
        );
      } else {
        handlers.onSpeakAndNotice(`Searching for ${searchRes.query}.`);
      }
      return { handledLocally: true, deduplicated: false };
    }

    case 'app_launch': {
      const result = launchAllowlistedApp(
        parsed.appId,
        parsed.searchQuery,
        parsed.customUrl,
        parsed.customLabel
      );
      handlers.onClearClarification();
      handlers.onAppLaunchOutcome(result);
      if (result.popupBlocked && !result.confirmed) {
        handlers.onSpeakAndNotice(
          `Browser blocked opening ${result.label} automatically. Click Open to launch it.`,
          true
        );
      } else {
        handlers.onSpeakAndNotice(pickAppLaunchReply(result.label));
      }
      return { handledLocally: true, deduplicated: false };
    }

    case 'robot_movement': {
      if (parsed.action === 'reset_position') {
        handlers.onResetRobotPosition();
        handlers.onSpeakAndNotice('Robot position reset.');
      } else if (parsed.mode) {
        handlers.onSetMovementMode(parsed.mode);
        handlers.onSpeakAndNotice(`Movement set to ${parsed.mode}.`);
      }
      return { handledLocally: true, deduplicated: false };
    }

    case 'local_task': {
      if (parsed.action === 'repeat_last') {
        handlers.onRepeatLast();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'change_topic') {
        handlers.onClearClarification();
        handlers.onSpeakAndNotice('Sure, what would you like to do instead?');
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'create_reminder') {
        if (parsed.errorMessage || !parsed.reminderTitle) {
          handlers.onSpeakAndNotice(
            parsed.errorMessage || 'Could not parse reminder details.',
            true
          );
          return { handledLocally: true, deduplicated: false };
        }
        // If confirmed from conversational clarification (no delaySeconds), save immediately
        if (parsed.dueAtIso && parsed.deadline && parsed.startTime && !parsed.delaySeconds) {
          handlers.onSaveConfirmedReminder({
            title: parsed.reminderTitle,
            deadline: parsed.deadline,
            startTime: parsed.startTime,
            dueAtIso: parsed.dueAtIso,
            recurrence: parsed.recurrence,
            recurrenceWeekday: parsed.recurrenceWeekday,
          });
          handlers.onSpeakAndNotice(
            `Saved reminder "${parsed.reminderTitle}" for ${parsed.deadline} at ${parsed.startTime}.`
          );
          return { handledLocally: true, deduplicated: false };
        }

        const targetDate = parsed.dueAtIso
          ? new Date(parsed.dueAtIso)
          : new Date(Date.now() + (parsed.delaySeconds || 60) * 1000);
        const hh = parsed.startTime?.split(':')[0] ?? String(targetDate.getHours()).padStart(2, '0');
        const mm = parsed.startTime?.split(':')[1] ?? String(targetDate.getMinutes()).padStart(2, '0');
        handlers.onProposeReminder({
          id: `draft-${Date.now()}`,
          title: parsed.reminderTitle,
          delaySeconds: parsed.delaySeconds ?? Math.max(10, Math.round((targetDate.getTime() - Date.now()) / 1000)),
          isTestSeconds: Boolean(parsed.isTestSeconds),
          scheduledTime: `${hh}:${mm}`,
          deadline: parsed.deadline || getLocalDateString(targetDate),
        });
        handlers.onSpeakAndNotice(
          `Confirm reminder "${parsed.reminderTitle}" for ${hh}:${mm}.`
        );
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'daily_briefing') {
        handlers.onDailyBriefing();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'show_tasks') {
        handlers.onShowTasks();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'complete_last_reminder') {
        handlers.onCompleteLastReminder();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'move_last_reminder_tomorrow') {
        handlers.onMoveLastReminderTomorrow();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'cancel_last_reminder') {
        handlers.onCancelLastReminder();
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'open_plan_my_day') {
        handlers.onOpenPlanMyDay();
        handlers.onSpeakAndNotice('Opened Plan My Day.');
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'open_study_planner' || parsed.action === 'start_focus_timer') {
        handlers.onNavigate('student-autopilot');
        handlers.onSpeakAndNotice(
          parsed.action === 'start_focus_timer'
            ? `Opened Focus Timer (${parsed.focusMinutes ?? 25} min ready).`
            : 'Opened Student Autopilot.'
        );
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'tell_time') {
        const timeStr = new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        });
        handlers.onSpeakAndNotice(`The time is ${timeStr}.`);
        return { handledLocally: true, deduplicated: false };
      }

      if (parsed.action === 'tell_date') {
        const dateStr = new Date().toLocaleDateString([], {
          weekday: 'long',
          year: 'numeric',
          month: 'long',
          day: 'numeric',
        });
        handlers.onSpeakAndNotice(`Today is ${dateStr}.`);
        return { handledLocally: true, deduplicated: false };
      }

      return { handledLocally: true, deduplicated: false };
    }

    case 'app_navigation': {
      if (parsed.specialTarget === 'live') {
        handlers.onEnterLive();
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'studio') {
        handlers.onSetHomepageStyle('virtual-world');
        handlers.onNavigate('command-center');
        handlers.onSpeakAndNotice('Switched to Studio homepage.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'classic') {
        handlers.onSetHomepageStyle('classic');
        handlers.onNavigate('command-center');
        handlers.onSpeakAndNotice('Switched to Classic Command Center.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'easy_mode_on') {
        handlers.onEnableEasyMode();
        handlers.onSpeakAndNotice('Easy Mode enabled.');
        return { handledLocally: true, deduplicated: false };
      }
      if (
        parsed.specialTarget === 'family_student' ||
        parsed.specialTarget === 'family_parent' ||
        parsed.specialTarget === 'family_senior' ||
        parsed.specialTarget === 'family_professional' ||
        parsed.specialTarget === 'family_general'
      ) {
        const profile = parsed.specialTarget.replace('family_', '') as FamilyProfileId;
        handlers.onSwitchFamilyProfile?.(profile);
        handlers.onSpeakAndNotice(`Switched to ${profile} mode.`);
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'accessibility_large_text') {
        handlers.onSetAccessibilityFlag?.('large_text');
        handlers.onSpeakAndNotice('Enabled larger readable text.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'minimize_agentx') {
        handlers.onMinimizeAgentX?.();
        handlers.onSpeakAndNotice('Minimising AgentX. Floating companion remains active.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'accessibility_slow_speech') {
        handlers.onSetAccessibilityFlag?.('slow_speech');
        handlers.onSpeakAndNotice('Enabled slower speech.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'scam_guard') {
        handlers.onOpenScamGuard();
        handlers.onSpeakAndNotice(
          'Opened Scam Guard. Paste the message or read clipboard once.'
        );
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'vision') {
        handlers.onOpenVision(null);
        handlers.onSpeakAndNotice('Opened AgentX Vision.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'vision_screen') {
        handlers.onOpenVision('screen');
        handlers.onSpeakAndNotice('Opened AgentX Vision. Click Allow Screen Share to begin.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'vision_camera') {
        handlers.onOpenVision('camera');
        handlers.onSpeakAndNotice('Opened AgentX Vision. Click Allow Camera to begin.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'daily_assistant') {
        handlers.onOpenDailyAssistant();
        handlers.onSpeakAndNotice('Opened Daily Assistant.');
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'medi_lens') {
        handlers.onOpenMediLens('overview');
        handlers.onSpeakAndNotice(
          'Opened AgentX MediLens. Upload or scan a medicine label, or enter the printed name.'
        );
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'medi_lens_scan') {
        handlers.onOpenMediLens('scan');
        handlers.onSpeakAndNotice(
          'Opened AgentX MediLens. Upload a medicine photo or use the camera to extract label text.'
        );
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.specialTarget === 'medi_lens_reminder') {
        handlers.onOpenMediLens('reminder');
        handlers.onSpeakAndNotice(
          'Opened AgentX MediLens prescription reminder form. Enter your prescribed timing and confirm.'
        );
        return { handledLocally: true, deduplicated: false };
      }
      if (parsed.targetNav) {
        handlers.onNavigate(parsed.targetNav);
        handlers.onSpeakAndNotice(`Opened ${parsed.targetNav.replace('-', ' ')}.`);
        return { handledLocally: true, deduplicated: false };
      }
      return { handledLocally: true, deduplicated: false };
    }

    case 'ai_fallback':
    default:
      handlers.onAiFallback(parsed.normalizedText || trimmed);
      return { handledLocally: false, deduplicated: false };
  }
}
