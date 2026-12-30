import { useCallback, useEffect, useRef, useState } from 'react';
import { getLocalDateString, parseTimeToMinutes } from '../services/planningService';
import type { StudyTask } from '../types/autopilot';
import type { FollowUpEvent, ReminderEvent } from '../types/planning';

function playReminderChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(659.25, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.22);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.5);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.55);
  } catch {
    // Ignore audio context block
  }
}

export function useReminderScheduler(params: {
  tasks: StudyTask[];
  nickname: string;
  onUpdateTask: (id: string, patch: Partial<StudyTask>) => void;
  onSpeakReminder?: (prompt: string) => void;
}) {
  const { tasks, nickname, onUpdateTask, onSpeakReminder } = params;

  const [activeReminder, setActiveReminder] = useState<ReminderEvent | null>(null);
  const [activeFollowUp, setActiveFollowUp] = useState<FollowUpEvent | null>(null);
  const [reminderSoundEnabled, setReminderSoundEnabled] = useState(true);
  const [notificationPermission, setNotificationPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? window.Notification.permission
      : 'unsupported'
  );

  const tasksRef = useRef(tasks);
  const soundRef = useRef(reminderSoundEnabled);
  const nameRef = useRef(nickname);
  const activeReminderRef = useRef(activeReminder);
  const activeFollowUpRef = useRef(activeFollowUp);
  const speakRef = useRef(onSpeakReminder);

  useEffect(() => {
    speakRef.current = onSpeakReminder;
  }, [onSpeakReminder]);

  useEffect(() => {
    tasksRef.current = tasks;
  }, [tasks]);

  useEffect(() => {
    soundRef.current = reminderSoundEnabled;
  }, [reminderSoundEnabled]);

  useEffect(() => {
    nameRef.current = nickname;
  }, [nickname]);

  useEffect(() => {
    activeReminderRef.current = activeReminder;
  }, [activeReminder]);

  useEffect(() => {
    activeFollowUpRef.current = activeFollowUp;
  }, [activeFollowUp]);

  const requestNotificationPermission = useCallback(async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setNotificationPermission('unsupported');
      return;
    }
    try {
      const perm = await window.Notification.requestPermission();
      setNotificationPermission(perm);
    } catch {
      // Ignore permission errors
    }
  }, []);

  const fireBrowserNotification = useCallback((title: string, body: string) => {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      window.Notification.permission === 'granted'
    ) {
      try {
        new window.Notification(title, { body });
      } catch {
        // Ignore browser notification failure
      }
    }
  }, []);

  const triggerReminderForTask = useCallback(
    (task: StudyTask, isDemo = false) => {
      const prefix = nameRef.current.trim() ? `${nameRef.current.trim()}, ` : '';
      const prompt = `${prefix}it's time for "${task.title}". Ready to start?`;
      const nowIso = new Date().toISOString();
      const evt: ReminderEvent = {
        id: `rem-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        scheduledTime: task.startTime || 'Now',
        prompt,
        isDemo,
        firedAt: nowIso,
      };
      setActiveReminder(evt);
      onUpdateTask(task.id, {
        reminderTriggeredAt: nowIso,
        snoozedUntil: undefined,
      });
      if (soundRef.current) playReminderChime();
      speakRef.current?.(prompt);
      fireBrowserNotification('AgentX Reminder', prompt);
    },
    [fireBrowserNotification, onUpdateTask]
  );

  const triggerFollowUpForTask = useCallback(
    (task: StudyTask, isDemo = false) => {
      const prompt = `Have you completed "${task.title}"?`;
      setActiveFollowUp({
        id: `fu-${Date.now()}`,
        taskId: task.id,
        taskTitle: task.title,
        prompt,
        reason: 'missed_window',
        isDemo,
      });
      speakRef.current?.(`Have you completed ${task.title}?`);
    },
    []
  );

  // Periodic local check every 2s (handles exact seconds/minutes & recovers missed/snoozed reminders)
  useEffect(() => {
    const evaluateTasks = () => {
      if (activeReminderRef.current) return;

      const now = new Date();
      const nowMs = now.getTime();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const todayLocal = getLocalDateString(now);

      // 1. Check snoozed or due/overdue reminders (max 1 at a time to avoid flooding)
      for (const task of tasksRef.current) {
        if (task.completed || !task.reminderEnabled) continue;

        if (task.snoozedUntil) {
          if (new Date(task.snoozedUntil).getTime() > nowMs) continue;
          // Snooze window elapsed -> fire reminder
          triggerReminderForTask(task, Boolean(task.isDemo));
          return;
        }

        if (task.reminderTriggeredAt) continue;

        if (task.dueAtIso) {
          if (nowMs >= new Date(task.dueAtIso).getTime()) {
            triggerReminderForTask(task, Boolean(task.isDemo));
            return;
          }
          continue;
        }

        const startMins = parseTimeToMinutes(task.startTime);
        if (startMins === null) continue;

        const isPastDay = Boolean(task.deadline && task.deadline < todayLocal);
        const isDueToday =
          (!task.deadline || task.deadline === todayLocal) && nowMinutes >= startMins;

        if (isPastDay || isDueToday) {
          triggerReminderForTask(task, Boolean(task.isDemo));
          return;
        }
      }

      // 2. Check missed-window follow-ups (never repeat if followUpDismissedAt is persisted)
      if (activeFollowUpRef.current) return;

      for (const task of tasksRef.current) {
        if (task.completed || task.followUpDismissedAt) continue;
        if (task.snoozedUntil && new Date(task.snoozedUntil).getTime() > nowMs) continue;

        const endMins = parseTimeToMinutes(task.endTime);
        const isPastDay = Boolean(task.deadline && task.deadline < todayLocal);
        const isPastTodayEnd =
          (!task.deadline || task.deadline === todayLocal) &&
          endMins !== null &&
          nowMinutes > endMins;

        if ((isPastDay || isPastTodayEnd) && task.reminderTriggeredAt) {
          triggerFollowUpForTask(task, Boolean(task.isDemo));
          return;
        }
      }
    };

    evaluateTasks();
    const id = window.setInterval(evaluateTasks, 2_000);
    return () => window.clearInterval(id);
  }, [triggerFollowUpForTask, triggerReminderForTask]);

  const snoozeReminder = useCallback(
    (taskId: string, minutes: number) => {
      const snoozeIso = new Date(Date.now() + minutes * 60_000).toISOString();
      onUpdateTask(taskId, { snoozedUntil: snoozeIso, dueAtIso: snoozeIso });
      setActiveReminder(null);
      setActiveFollowUp(null);
    },
    [onUpdateTask]
  );

  const completeTaskOrAdvanceRecurring = useCallback(
    (task: StudyTask) => {
      if (task.recurrence === 'daily' || task.recurrence === 'weekly') {
        const base = task.deadline ? new Date(`${task.deadline}T00:00:00`) : new Date();
        base.setDate(base.getDate() + (task.recurrence === 'weekly' ? 7 : 1));
        const nextDate = getLocalDateString(base);
        let nextDueIso: string | undefined;
        if (task.startTime) {
          const [hh, mm] = task.startTime.split(':').map(Number);
          base.setHours(hh || 9, mm || 0, 0, 0);
          nextDueIso = base.toISOString();
        }
        onUpdateTask(task.id, {
          deadline: nextDate,
          dueAtIso: nextDueIso,
          reminderTriggeredAt: undefined,
          snoozedUntil: undefined,
          followUpDismissedAt: undefined,
          completed: false,
        });
      } else {
        onUpdateTask(task.id, { completed: true, snoozedUntil: undefined });
      }
      setActiveReminder(null);
      setActiveFollowUp(null);
    },
    [onUpdateTask]
  );

  const dismissReminder = useCallback(() => setActiveReminder(null), []);

  const dismissFollowUp = useCallback(() => {
    const current = activeFollowUpRef.current;
    if (current) {
      onUpdateTask(current.taskId, {
        followUpDismissedAt: new Date().toISOString(),
      });
    }
    setActiveFollowUp(null);
  }, [onUpdateTask]);

  return {
    activeReminder,
    activeFollowUp,
    reminderSoundEnabled,
    setReminderSoundEnabled,
    notificationPermission,
    requestNotificationPermission,
    triggerReminderForTask,
    triggerFollowUpForTask,
    snoozeReminder,
    completeTaskOrAdvanceRecurring,
    dismissReminder,
    dismissFollowUp,
  };
}
