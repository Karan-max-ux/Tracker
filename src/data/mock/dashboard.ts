import type {
  AiRecommendation,
  DashboardStat,
  UpcomingDeadline,
  UserProfile,
} from "@/types";

export const MOCK_USER: UserProfile = {
  name: "Alex Rivera",
  initials: "AR",
  workspaceLabel: "Personal workspace",
  hasUnreadNotifications: true,
};

export const DASHBOARD_STATS: DashboardStat[] = [
  {
    id: "active-courses",
    label: "Active Courses",
    value: "4",
    description: "Currently learning",
    icon: "book-open",
  },
  {
    id: "overall-progress",
    label: "Overall Progress",
    value: "43%",
    description: "Across all courses",
    icon: "trending-up",
  },
  {
    id: "remaining-workload",
    label: "Remaining Workload",
    value: "63.2h",
    description: "Estimated study time",
    icon: "clock",
  },
  {
    id: "todays-target",
    label: "Today's Target",
    value: "3h 00m",
    description: "Planned study duration",
    icon: "calendar",
  },
];

export const AI_RECOMMENDATION: AiRecommendation = {
  title: "Prioritize DAA Today",
  subtitle: "45 min suggested · High priority",
  message:
    "Your DAA course has more remaining work. Consider completing one focused session today before starting another course.",
  ctaLabel: "Open AI Assistant",
  ctaHref: "/assistant",
};

export const UPCOMING_DEADLINES: UpcomingDeadline[] = [
  {
    id: "deadline-daa",
    courseId: "data-structures-algorithms",
    courseTitle: "Data Structures and Algorithms",
    priority: "Urgent",
    dueDateLabel: "Jan 12, 2027",
    daysLeft: 13,
    progress: 35,
  },
  {
    id: "deadline-react",
    courseId: "react-complete-guide",
    courseTitle: "React.js — Complete Guide",
    priority: "Medium",
    dueDateLabel: "Jan 18, 2027",
    daysLeft: 19,
    progress: 72,
  },
  {
    id: "deadline-nextjs",
    courseId: "nextjs-app-router",
    courseTitle: "Next.js — App Router Mastery",
    priority: "Medium",
    dueDateLabel: "Jan 25, 2027",
    daysLeft: 26,
    progress: 48,
  },
];
