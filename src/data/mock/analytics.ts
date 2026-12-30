import type {
  AnalyticsCourseCompletion,
  AnalyticsStat,
  ConsistencyLevel,
  ProductivityInsight,
  WeeklyStudyHourPoint,
} from "@/types";

export const ANALYTICS_SUMMARY_STATS: AnalyticsStat[] = [
  {
    id: "total-study-hours",
    label: "Total Study Hours",
    value: "124.5h",
    description: "All-time logged",
  },
  {
    id: "weekly-study-hours",
    label: "Weekly Study Hours",
    value: "13.2h",
    description: "91% of 14.5h target",
  },
  {
    id: "average-daily-time",
    label: "Average Daily Time",
    value: "2h 15m",
    description: "Across active days",
  },
  {
    id: "completion-rate",
    label: "Completion Rate",
    value: "86%",
    description: "Planned tasks finished",
  },
];

export const WEEKLY_STUDY_HOURS_DATA: WeeklyStudyHourPoint[] = [
  { day: "Mon", planned: 1.8, actual: 1.65 },
  { day: "Tue", planned: 2.25, actual: 2.1 },
  { day: "Wed", planned: 2.7, actual: 2.55 },
  { day: "Thu", planned: 1.95, actual: 1.95 },
  { day: "Fri", planned: 2.4, actual: 1.8 },
  { day: "Sat", planned: 1.2, actual: 1.35 },
  { day: "Sun", planned: 1.5, actual: 1.2 },
];

export const ANALYTICS_COURSE_COMPLETION: AnalyticsCourseCompletion[] = [
  { id: "react", title: "React.js", progress: 72 },
  { id: "nextjs", title: "Next.js", progress: 48 },
  { id: "daa", title: "Data Structures & Algorithms", progress: 35 },
  { id: "devops", title: "DevOps & CI/CD", progress: 18 },
];

// 3 rows x 12 columns matching the Stitch Study Consistency heatmap
export const STUDY_CONSISTENCY_HEATMAP: ConsistencyLevel[] = [
  1, 2, 3, 0, 2, 3, 1, 3, 2, 1, 3, 3,
  3, 1, 2, 3, 0, 2, 3, 1, 3, 2, 3, 2,
  2, 3, 1, 2, 3, 3, 0, 2, 3, 3, 1, 3,
];

export const PRODUCTIVITY_INSIGHTS: ProductivityInsight[] = [
  { id: "most-studied", label: "Most studied course", value: "React.js" },
  { id: "most-productive", label: "Most productive day", value: "Wednesday" },
  {
    id: "avg-session",
    label: "Average session duration",
    value: "48 min",
    tabular: true,
  },
  {
    id: "weekly-completion",
    label: "Weekly target completion",
    value: "91%",
    tabular: true,
  },
  {
    id: "missed-sessions",
    label: "Missed sessions (30d)",
    value: "2",
    tabular: true,
  },
  {
    id: "next-completion",
    label: "Next predicted completion",
    value: "React.js · Jan 15",
    tabular: true,
  },
];
