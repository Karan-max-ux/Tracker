export type StudySessionStatus = "Scheduled" | "Completed" | "Cancelled";

export interface StudySessionRecord {
  id: string;
  title: string;
  description?: string;
  courseId?: string;
  taskId?: string;
  date: string; // Local calendar date YYYY-MM-DD
  startTime: string; // Local 24h time HH:mm
  endTime: string; // Local 24h time HH:mm
  status: StudySessionStatus;
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  completedAt?: string; // ISO timestamp
}

export interface CreateStudySessionInput {
  title: string;
  description?: string;
  courseId?: string;
  taskId?: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  status?: StudySessionStatus;
}

export interface UpdateStudySessionInput {
  title?: string;
  description?: string | null;
  courseId?: string | null;
  taskId?: string | null;
  date?: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  status?: StudySessionStatus;
}

export interface StudySessionFieldErrors {
  title?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  courseId?: string;
  taskId?: string;
  conflict?: string;
}

export type StudySessionMutationResult =
  | { ok: true; session: StudySessionRecord }
  | { ok: false; error: string; fieldErrors: StudySessionFieldErrors };

export interface StudySessionWeekSummary {
  totalPlannedMinutes: number;
  completedMinutes: number;
  remainingMinutes: number;
  scheduledCount: number;
  completedCount: number;
  cancelledCount: number;
}
