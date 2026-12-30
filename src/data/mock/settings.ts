import type {
  AvailabilityDayWindow,
  NotificationSetting,
  PersonalCommitment,
} from "@/types";

export const AVAILABILITY_WINDOWS: AvailabilityDayWindow[] = [
  {
    id: "mon",
    day: "Monday",
    enabled: true,
    startTime: "08:00",
    endTime: "11:30",
    note: "Break: 15 min",
  },
  {
    id: "tue",
    day: "Tuesday",
    enabled: true,
    startTime: "08:00",
    endTime: "11:30",
    note: "Break: 15 min",
  },
  {
    id: "wed",
    day: "Wednesday",
    enabled: true,
    startTime: "08:00",
    endTime: "20:00",
    note: "Break: 15 min",
  },
  {
    id: "thu",
    day: "Thursday",
    enabled: true,
    startTime: "09:00",
    endTime: "12:00",
    note: "Break: 15 min",
  },
  {
    id: "fri",
    day: "Friday",
    enabled: true,
    startTime: "14:00",
    endTime: "17:00",
    note: "Break: 15 min",
  },
  {
    id: "sat",
    day: "Saturday",
    enabled: false,
    startTime: "09:00",
    endTime: "12:00",
    note: "Unavailable",
  },
  {
    id: "sun",
    day: "Sunday",
    enabled: true,
    startTime: "14:00",
    endTime: "16:00",
    note: "Weekly review",
  },
];

export const PERSONAL_COMMITMENTS: PersonalCommitment[] = [
  {
    id: "commit-college",
    category: "College / School",
    title: "Morning Lectures",
    scheduleLabel: "Mon–Fri · 12:00 – 14:00 · Repeats weekly",
  },
  {
    id: "commit-sleep",
    category: "Sleep",
    title: "Night Rest",
    scheduleLabel: "Daily · 23:00 – 07:00 · Repeats daily",
  },
  {
    id: "commit-exercise",
    category: "Exercise",
    title: "Gym & Running",
    scheduleLabel: "Mon, Wed, Fri · 17:30 – 18:30 · Repeats weekly",
  },
  {
    id: "commit-meals",
    category: "Meals",
    title: "Dinner Break",
    scheduleLabel: "Daily · 18:30 – 19:00 · Repeats daily",
  },
];

export const NOTIFICATION_SETTINGS: NotificationSetting[] = [
  {
    id: "daily-reminders",
    title: "Daily study reminders",
    description: "Morning summary of today's planned sessions",
    defaultEnabled: true,
  },
  {
    id: "deadline-reminders",
    title: "Upcoming deadline reminders",
    description: "Notify 7 days and 2 days before target dates",
    defaultEnabled: true,
  },
  {
    id: "missed-task-reminders",
    title: "Missed task reminders",
    description: "Prompt to reschedule unfinished sessions",
    defaultEnabled: true,
  },
  {
    id: "revision-reminders",
    title: "Revision reminders",
    description: "Spaced repetition check-ins for completed modules",
    defaultEnabled: false,
  },
  {
    id: "weekly-summary",
    title: "Weekly progress summary",
    description: "Sunday evening recap of completed hours",
    defaultEnabled: true,
  },
];
