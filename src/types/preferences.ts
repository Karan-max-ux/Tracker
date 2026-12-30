import type { WeekdayKey } from "./availability";

export type StudyTimePreference =
  | "morning"
  | "afternoon"
  | "evening"
  | "flexible";

export type FocusPreference = "pomodoro" | "deep-work" | "balanced";

export type SchedulingStrategy =
  | "balanced"
  | "deadline-first"
  | "shortest-first"
  | "high-priority-first";

export type DateFormatPreference = "mmm" | "iso" | "dmy";

export type WeekStartDay = "mon" | "sun";

export type InterfaceDensity = "comfortable" | "compact";

export type DefaultCoursePriority = "low" | "medium" | "high";

export type NotificationPreferenceId =
  | "daily-reminders"
  | "deadline-reminders"
  | "missed-task-reminders"
  | "revision-reminders"
  | "weekly-summary";

export interface PreferencesConfig {
  version: 1;
  // General
  displayName: string;
  timeZone: string;
  dateFormat: DateFormatPreference;
  weekStartDay: WeekStartDay;
  // Study Goals
  dailyTargetMinutes: number;
  weeklyTargetMinutes: number;
  preferredStudyDays: WeekdayKey[];
  // Study Session & Breaks
  minSessionMinutes: number;
  preferredSessionMinutes: number;
  maxSessionMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakFrequency: number;
  // Preferred Study Time
  preferredStartTime: string; // HH:mm
  preferredEndTime: string; // HH:mm
  studyTimePreference: StudyTimePreference;
  // Study Behaviour
  focusPreference: FocusPreference;
  schedulingStrategy: SchedulingStrategy;
  allowMultipleSessionsPerDay: boolean;
  allowWeekendStudy: boolean;
  defaultCoursePriority: DefaultCoursePriority;
  // Notifications
  notifications: Record<NotificationPreferenceId, boolean>;
  // Appearance
  theme: "light";
  density: InterfaceDensity;
  updatedAt: string; // ISO timestamp
}

export interface PreferencesFieldErrors {
  displayName?: string;
  dailyTargetMinutes?: string;
  weeklyTargetMinutes?: string;
  preferredStudyDays?: string;
  minSessionMinutes?: string;
  preferredSessionMinutes?: string;
  maxSessionMinutes?: string;
  shortBreakMinutes?: string;
  longBreakMinutes?: string;
  longBreakFrequency?: string;
  preferredStartTime?: string;
  preferredEndTime?: string;
}

export type PreferencesSaveResult =
  | { ok: true }
  | { ok: false; error: string; fieldErrors: PreferencesFieldErrors };
