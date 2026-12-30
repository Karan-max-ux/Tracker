import type {
  AvailabilityDayWindow,
  NotificationSetting,
  PersonalCommitment,
  PlatformIntegration,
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

export const PLATFORM_INTEGRATIONS: PlatformIntegration[] = [
  {
    id: "youtube",
    name: "YouTube",
    subtitle: "Playlist & video duration extraction",
    description:
      "Automatically extracts playlist modules, lesson titles, and exact video durations from public YouTube links.",
    status: "Connected",
    metaLabel: "API synced",
    actionLabel: "Manage",
    actionVariant: "outline",
    icon: "play-square",
  },
  {
    id: "udemy",
    name: "Udemy",
    subtitle: "Public syllabus & progress sync",
    description:
      "Connect your Udemy account to import enrolled courses and sync completed lectures where supported.",
    status: "Not connected",
    metaLabel: "OAuth / Token",
    actionLabel: "Connect",
    actionVariant: "default",
    icon: "graduation-cap",
  },
  {
    id: "coursera",
    name: "Coursera",
    subtitle: "Direct API sync unavailable",
    description:
      "Coursera does not provide public progress APIs. Public course metadata can be imported or entered manually.",
    status: "Unsupported",
    metaLabel: "Manual tracking",
    actionLabel: "Add Manually",
    actionHref: "/courses/new",
    actionVariant: "outline",
    icon: "book-marked",
  },
  {
    id: "other",
    name: "Other Websites",
    subtitle: "edX, Frontend Masters, Docs",
    description:
      "Create courses manually from any learning website with custom modules, lesson durations, and target deadlines.",
    status: "Manual import available",
    metaLabel: "Any URL",
    actionLabel: "Import Course",
    actionHref: "/courses/new",
    actionVariant: "outline",
    icon: "globe",
  },
];
