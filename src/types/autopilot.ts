import type { PreferredLanguage } from './agentx';

export type AutopilotTabId =
  | 'overview'
  | 'exam-prep'
  | 'notes-studio'
  | 'study-planner'
  | 'quiz-master'
  | 'coding-companion'
  | 'library';

export type StudyPriority = 'high' | 'medium' | 'low';

export type TaskRecurrence = 'none' | 'daily' | 'weekly' | 'monthly';

export interface MedicineReminderMeta {
  medicineName: string;
  refillDate?: string;
  remainingQuantity?: number;
  expiryDate?: string;
  lastStatus?: 'taken' | 'skipped' | 'snoozed';
}

export interface StudyTask {
  id: string;
  title: string;
  subject: string;
  priority: StudyPriority;
  deadline: string;
  daySlot: 'Mon' | 'Tue' | 'Wed' | 'Fri' | 'Thu' | 'Sat' | 'Sun';
  startTime?: string;
  endTime?: string;
  durationMinutes?: number;
  reminderEnabled?: boolean;
  reminderTriggeredAt?: string;
  snoozedUntil?: string;
  followUpDismissedAt?: string;
  dueAtIso?: string;
  recurrence?: TaskRecurrence;
  recurrenceWeekday?: number;
  recurrenceMonthDay?: number;
  advanceAlertMinutes?: number;
  goalId?: string;
  medicineMeta?: MedicineReminderMeta;
  isFixedCommitment?: boolean;
  proposalId?: string;
  isDemo?: boolean;
  completed: boolean;
  createdAt: string;
}

export type NotesSectionType =
  | 'revision_notes'
  | 'topic_summaries'
  | 'definitions'
  | 'formulas'
  | 'flashcards'
  | 'practice_questions';

export interface LibraryArtifact {
  id: string;
  title: string;
  subject: string;
  category: string;
  format: 'md' | 'txt';
  content: string;
  createdAt: string;
  missionId: string;
  isDemo: true;
}

export interface QuizQuestion {
  id: string;
  difficulty: 'easy' | 'medium' | 'hard';
  subject: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

/**
 * Typed Backend-Ready Request Contracts (Phase 8+ Gemini / FastAPI)
 */
export interface ExamPrepRequest {
  subject: string;
  examDate: string;
  availableMinutes: number;
  syllabusText: string;
  syllabusFileName?: string;
  prepLevel: 'beginner' | 'intermediate' | 'advanced';
  preferredLanguage: PreferredLanguage;
}

export interface NotesGenerationRequest {
  subject: string;
  topic: string;
  sectionType: NotesSectionType;
  preferredLanguage: PreferredLanguage;
}

export interface QuizGenerationRequest {
  subject: string;
  difficulty: 'easy' | 'medium' | 'hard';
  questionCount: number;
}

export interface CodingHelpRequest {
  language: string;
  code: string;
  errorDescription: string;
  screenshotAttached: boolean;
  requestType: 'explain' | 'debug';
}

export interface StudyPlanRequest {
  subjects: string[];
  tasks: StudyTask[];
  horizon: 'daily' | 'weekly';
}
