import type {
  CalendarDayHeader,
  CalendarDayListSession,
  CalendarMonthCell,
  CalendarTimeRow,
  CalendarWeekSummaryMetric,
} from "@/types";

export const CALENDAR_MONTH_LABEL = "December 2026";
export const CALENDAR_DAY_TITLE = "Wednesday, December 30, 2026";

export const CALENDAR_WEEK_DAYS: CalendarDayHeader[] = [
  { dayShort: "Mon", dayNumber: 28 },
  { dayShort: "Tue", dayNumber: 29 },
  { dayShort: "Wed", dayNumber: 30, isToday: true },
  { dayShort: "Thu", dayNumber: 31 },
  { dayShort: "Fri", dayNumber: 1 },
  { dayShort: "Sat", dayNumber: 2 },
  { dayShort: "Sun", dayNumber: 3 },
];

export const CALENDAR_TIME_ROWS: CalendarTimeRow[] = [
  {
    time: "08:00",
    sessions: [
      {
        id: "cal-mon-0800",
        dayIndex: 0,
        title: "React State",
        courseLabel: "React.js",
        durationLabel: "45m",
        status: "Completed",
      },
      {
        id: "cal-wed-0800",
        dayIndex: 2,
        title: "React Props",
        courseLabel: "React.js",
        durationLabel: "45m",
        status: "Completed",
      },
    ],
  },
  {
    time: "09:30",
    sessions: [
      {
        id: "cal-tue-0930",
        dayIndex: 1,
        title: "Graph Traversal",
        courseLabel: "DAA",
        durationLabel: "45m",
        status: "Missed",
      },
      {
        id: "cal-wed-0930",
        dayIndex: 2,
        title: "App Router",
        courseLabel: "Next.js",
        durationLabel: "60m",
        status: "Locked",
      },
      {
        id: "cal-thu-0930",
        dayIndex: 3,
        title: "Server Actions",
        courseLabel: "Next.js",
        durationLabel: "60m",
        status: "Planned",
      },
    ],
  },
  {
    time: "12:00",
    unavailableLabel: "Unavailable · Lunch & College Classes (12:00 – 14:00)",
    sessions: [],
  },
  {
    time: "14:00",
    sessions: [
      {
        id: "cal-mon-1400",
        dayIndex: 0,
        title: "Trees & Heaps",
        courseLabel: "DAA",
        durationLabel: "45m",
        status: "Postponed",
      },
      {
        id: "cal-wed-1400",
        dayIndex: 2,
        title: "Dynamic Prog.",
        courseLabel: "DAA",
        durationLabel: "45m",
        status: "Planned",
      },
      {
        id: "cal-fri-1400",
        dayIndex: 4,
        title: "DAA Revision",
        courseLabel: "DAA",
        durationLabel: "60m",
        status: "Planned",
      },
      {
        id: "cal-sun-1400",
        dayIndex: 6,
        title: "Weekly Review",
        courseLabel: "All Courses",
        durationLabel: "30m",
        status: "Planned",
      },
    ],
  },
  {
    time: "19:00",
    sessions: [
      {
        id: "cal-wed-1900",
        dayIndex: 2,
        title: "Intro to CI/CD",
        courseLabel: "DevOps",
        durationLabel: "30m",
        status: "Planned",
      },
    ],
  },
];

export const CALENDAR_DAY_SESSIONS: CalendarDayListSession[] = [
  {
    id: "day-0800",
    timeRange: "08:00 – 08:45",
    title: "React — State and Props",
    courseTitle: "React.js — Complete Guide",
    status: "Completed",
  },
  {
    id: "day-0930",
    timeRange: "09:30 – 10:30",
    title: "Next.js — App Router",
    courseTitle: "Next.js — App Router Mastery",
    status: "Locked",
  },
  {
    id: "day-1400",
    timeRange: "14:00 – 14:45",
    title: "Dynamic Programming",
    courseTitle: "Data Structures and Algorithms",
    status: "Planned",
  },
  {
    id: "day-1900",
    timeRange: "19:00 – 19:30",
    title: "Introduction to CI/CD",
    courseTitle: "DevOps & CI/CD Foundations",
    status: "Planned",
  },
];

export const CALENDAR_MONTH_CELLS: CalendarMonthCell[] = [
  { dayNumber: 28, sessionCount: 0, isMuted: true },
  { dayNumber: 29, sessionCount: 0, isMuted: true },
  { dayNumber: 30, sessionCount: 4, isToday: true },
  { dayNumber: 31, sessionCount: 2 },
  { dayNumber: 1, sessionCount: 2 },
  { dayNumber: 2, sessionCount: 0, isMuted: true },
  { dayNumber: 3, sessionCount: 1 },
];

export const CALENDAR_WEEK_SUMMARY: CalendarWeekSummaryMetric[] = [
  { id: "total-planned", label: "Total planned", value: "14.5h" },
  { id: "completed", label: "Completed", value: "6.5h" },
  { id: "remaining", label: "Remaining", value: "8.0h" },
  { id: "available", label: "Available slots", value: "21.0h" },
];
