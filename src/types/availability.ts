export type WeekdayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";

export interface AvailabilityTimeWindow {
  id: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface DayAvailability {
  day: WeekdayKey;
  enabled: boolean;
  windows: AvailabilityTimeWindow[];
}

export type CommitmentCategory =
  | "College"
  | "Work"
  | "Travel"
  | "Sleep"
  | "Meals"
  | "Exercise"
  | "Personal"
  | "Other";

export type CommitmentRecurrence = "recurring" | "one-time";

export interface CommitmentRecord {
  id: string;
  title: string;
  category: CommitmentCategory;
  description?: string;
  enabled: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm (may be earlier than startTime for overnight commitments)
  recurrence: CommitmentRecurrence;
  weekdays: WeekdayKey[]; // Used when recurrence === "recurring"
  startDate?: string; // Optional YYYY-MM-DD for recurring
  endDate?: string; // Optional YYYY-MM-DD for recurring
  specificDate?: string; // Required YYYY-MM-DD for one-time
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
}

export interface CommitmentDateSegment {
  commitment: CommitmentRecord;
  date: string; // Local YYYY-MM-DD occupied by this segment
  startTime: string; // HH:mm ("00:00" on continuation day)
  endTime: string; // HH:mm ("24:00" on start day of overnight commitment)
  startMinutes: number; // 0..1440
  endMinutes: number; // 0..1440
  isOvernightStart: boolean;
  isOvernightContinuation: boolean;
}

export interface AvailabilityConfig {
  version: 1;
  weekly: DayAvailability[];
  commitments: CommitmentRecord[];
  updatedAt: string; // ISO timestamp
}

export interface CommitmentInput {
  title: string;
  category: CommitmentCategory;
  description?: string;
  enabled?: boolean;
  startTime: string;
  endTime: string;
  recurrence: CommitmentRecurrence;
  weekdays: WeekdayKey[];
  startDate?: string;
  endDate?: string;
  specificDate?: string;
}

export interface CommitmentFieldErrors {
  title?: string;
  startTime?: string;
  endTime?: string;
  weekdays?: string;
  startDate?: string;
  endDate?: string;
  specificDate?: string;
  conflict?: string;
}

export type AvailabilitySaveResult =
  | { ok: true }
  | { ok: false; error: string; dayErrors: Partial<Record<WeekdayKey, string>> };

export type CommitmentMutationResult =
  | { ok: true; commitment: CommitmentRecord }
  | { ok: false; error: string; fieldErrors: CommitmentFieldErrors };
