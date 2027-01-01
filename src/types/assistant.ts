export type AssistantRole = "user" | "assistant";

export type AssistantMessageStatus = "complete" | "streaming" | "error";

export type AssistantSourceMode = "openai" | "local-fallback";

export type AssistantActionStatus =
  | "pending"
  | "confirmed"
  | "cancelled"
  | "failed";

export interface AssistantPlanItem {
  id: string;
  title: string;
  durationLabel: string;
  courseId?: string;
}

export interface AssistantPlanCard {
  title: string;
  totalLabel: string;
  items: AssistantPlanItem[];
}

export interface CreateSessionProposalPayload {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  courseId?: string;
  taskId?: string;
  description?: string;
}

export interface CreateTaskProposalPayload {
  title: string;
  dueDate: string; // YYYY-MM-DD
  priority: "Low" | "Medium" | "High";
  courseId?: string;
  durationMinutes?: number;
  description?: string;
}

export interface RescheduleSessionProposalPayload {
  sessionId: string;
  sessionTitle: string; // Display snapshot at proposal time (re-verified on confirm)
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export type AssistantActionProposal =
  | {
      id: string;
      kind: "create_session";
      summary: string;
      status: AssistantActionStatus;
      error?: string;
      payload: CreateSessionProposalPayload;
    }
  | {
      id: string;
      kind: "create_task";
      summary: string;
      status: AssistantActionStatus;
      error?: string;
      payload: CreateTaskProposalPayload;
    }
  | {
      id: string;
      kind: "reschedule_session";
      summary: string;
      status: AssistantActionStatus;
      error?: string;
      payload: RescheduleSessionProposalPayload;
    };

export interface AssistantMessage {
  id: string;
  role: AssistantRole;
  content: string;
  createdAt: string; // ISO timestamp
  status: AssistantMessageStatus;
  sourceMode?: AssistantSourceMode;
  errorMessage?: string;
  planCard?: AssistantPlanCard;
  actionProposals?: AssistantActionProposal[];
}

export interface AssistantConversation {
  id: string;
  title: string;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  messages: AssistantMessage[];
}

// Compact, read-only workspace snapshot built fresh per request (never persisted in conversations)
export interface AssistantContextPayload {
  todayDate: string; // Local YYYY-MM-DD
  timeZone: string;
  courses: Array<{
    id: string;
    title: string;
    shortTitle: string;
    platform: string;
    status: string;
    priority: string;
    targetDate: string;
    progress: number;
    remainingMinutes: number;
    remainingDurationState?: "known" | "mixed" | "all-unknown";
    completedLessons: number;
    totalLessons: number;
    nextLessons: string[]; // Capped sample of incomplete lessons
  }>;
  tasks: {
    overdue: Array<{
      id: string;
      title: string;
      dueDate: string;
      priority: string;
      courseId?: string;
      courseTitle?: string;
    }>;
    today: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      courseId?: string;
      courseTitle?: string;
    }>;
    upcoming: Array<{
      id: string;
      title: string;
      dueDate: string;
      priority: string;
      courseId?: string;
      courseTitle?: string;
    }>;
  };
  sessions: {
    uncompletedPast: Array<{
      id: string;
      title: string;
      date: string;
      startTime: string;
      endTime: string;
      courseId?: string;
      courseTitle?: string;
    }>;
    upcomingAndToday: Array<{
      id: string;
      title: string;
      date: string;
      startTime: string;
      endTime: string;
      status: string;
      courseId?: string;
      courseTitle?: string;
    }>;
  };
  availability: {
    hasAnyEnabledWindow: boolean;
    weekly: Array<{
      day: "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
      enabled: boolean;
      windows: Array<{ startTime: string; endTime: string }>;
    }>;
    blockedSegmentsNext7Days: Array<{
      date: string;
      title: string;
      category: string;
      startTime: string;
      endTime: string;
      startMinutes: number;
      endMinutes: number;
    }>;
  };
  preferences: {
    dailyTargetMinutes: number;
    weeklyTargetMinutes: number;
    minSessionMinutes: number;
    preferredSessionMinutes: number;
    maxSessionMinutes: number;
    shortBreakMinutes: number;
    preferredStartTime: string;
    preferredEndTime: string;
    studyTimePreference: string;
    schedulingStrategy: string;
  };
  analytics: {
    totalCompletedHours: number;
    weekCompletedHours: number;
    weekPlannedHours: number;
    weeklyTargetPercent: number | null;
    overallCourseProgress: number;
    averageDailyCompletedMinutes: number | null;
    taskCompletionRate: number | null;
    uncompletedPastSessionsCount: number;
    mostStudiedCourse: string | null;
    nextPredictedCompletion: string | null;
  };
}

export interface AIProviderRequest {
  messages: Array<{ role: AssistantRole; content: string }>;
  context: AssistantContextPayload | null;
  includeContext: boolean;
}

export interface AIProviderResponse {
  content: string;
  sourceMode: AssistantSourceMode;
  planCard?: AssistantPlanCard;
  actionProposals?: AssistantActionProposal[];
}

export interface AIProvider {
  id: string;
  generateReply(
    request: AIProviderRequest,
    signal?: AbortSignal,
  ): Promise<AIProviderResponse>;
}

export interface AssistantConfigStatus {
  openaiConfigured: boolean;
  activeMode: AssistantSourceMode;
}
