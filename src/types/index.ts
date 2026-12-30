export type CoursePlatform = "Udemy" | "Coursera" | "YouTube" | "Other";

export type CourseStatus = "In Progress" | "Not Started" | "Completed" | "Paused";

export type PriorityLevel = "Urgent" | "High" | "Medium" | "Low";

export type SessionStatus =
  | "Locked"
  | "Planned"
  | "Completed"
  | "Missed"
  | "Postponed";

export interface UserProfile {
  name: string;
  initials: string;
  workspaceLabel: string;
  hasUnreadNotifications: boolean;
}

export interface NavItem {
  label: string;
  href: string;
  icon:
    | "layout-dashboard"
    | "book-open"
    | "calendar"
    | "check-square"
    | "bar-chart-2"
    | "sparkles"
    | "clock"
    | "sliders"
    | "plug";
}

export interface NavGroup {
  title: string;
  items: NavItem[];
}

export type CourseIconName =
  | "code-2"
  | "globe"
  | "git-branch"
  | "terminal"
  | "check-circle-2"
  | "cpu";

export interface Course {
  id: string;
  title: string;
  shortTitle: string;
  category: string;
  instructor: string;
  platform: CoursePlatform;
  status: CourseStatus;
  priority: PriorityLevel;
  completedLessons: number;
  totalLessons: number;
  totalHours: number;
  remainingHours: number;
  progress: number;
  targetDate: string; // ISO YYYY-MM-DD
  targetDateLabel: string;
  shortTargetDateLabel?: string;
  datePrefix?: "Target" | "Finished";
  actionLabel?: "Open" | "Review" | "Start";
  icon?: CourseIconName;
  badgeLabel?: "Urgent" | "In Progress" | "Completed" | "Not Started" | "Paused";
}

export type LessonType = "Video" | "Exercise" | "Project" | "Reading";

export interface CourseLesson {
  id: string;
  title: string;
  type: LessonType;
  statusLabel: string;
  durationLabel: string;
  completed: boolean;
}

export interface CourseModule {
  id: string;
  title: string;
  durationLabel: string;
  completedCount: number;
  totalCount: number;
  defaultOpen?: boolean;
  lessons: CourseLesson[];
}

export interface CourseAssignment {
  id: string;
  title: string;
  scheduleLabel: string;
  statusLabel: "Upcoming" | "Revision" | "Done";
  completed?: boolean;
  highlighted?: boolean;
}

export interface CourseScheduleSummary {
  recommendedDaily: string;
  remainingWorkload: string;
  estimatedCompletion: string;
  currentTargetDate: string;
}

export interface CourseDetail {
  courseId: string;
  completedHours: number;
  modules: CourseModule[];
  schedule: CourseScheduleSummary;
  assignments: CourseAssignment[];
}

export interface ImportPreviewModule {
  id: string;
  title: string;
  lessonCount: number;
  durationLabel: string;
  highlighted?: boolean;
}

export interface ImportPreviewData {
  title: string;
  platform: CoursePlatform;
  moduleCount: number;
  lessonCount: number;
  totalDurationLabel: string;
  modules: ImportPreviewModule[];
}

export interface CourseSummaryStat {
  id: string;
  label: string;
  value: string;
}

export type CalendarViewMode = "day" | "week" | "month";

export interface CalendarWeekSlotSession {
  id: string;
  dayIndex: number; // 0 = Mon .. 6 = Sun
  title: string;
  courseLabel: string;
  durationLabel: string;
  status: SessionStatus;
}

export interface CalendarTimeRow {
  time: string;
  unavailableLabel?: string;
  sessions: CalendarWeekSlotSession[];
}

export interface CalendarDayHeader {
  dayShort: string;
  dayNumber: number;
  isToday?: boolean;
}

export interface CalendarDayListSession {
  id: string;
  timeRange: string;
  title: string;
  courseTitle: string;
  status: "Completed" | "Locked" | "Planned";
}

export interface CalendarMonthCell {
  dayNumber: number;
  sessionCount: number;
  isToday?: boolean;
  isMuted?: boolean;
}

export interface CalendarWeekSummaryMetric {
  id: string;
  label: string;
  value: string;
}

export type TaskStatusLabel = "Completed" | "Scheduled" | "Upcoming" | "Overdue";

export type TaskCategory = "today" | "upcoming" | "completed" | "overdue";

export interface TaskListItem {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  scheduledDateLabel: string;
  durationLabel: string;
  priority: "High" | "Medium" | "Low";
  status: TaskStatusLabel;
  completed: boolean;
  categories: TaskCategory[];
}

export interface AnalyticsStat {
  id: string;
  label: string;
  value: string;
  description: string;
}

export interface WeeklyStudyHourPoint {
  day: string;
  planned: number;
  actual: number;
}

export interface AnalyticsCourseCompletion {
  id: string;
  title: string;
  progress: number;
}

export type ConsistencyLevel = 0 | 1 | 2 | 3;

export interface ProductivityInsight {
  id: string;
  label: string;
  value: string;
  tabular?: boolean;
}

export interface AssistantPlanItem {
  id: string;
  title: string;
  durationLabel: string;
}

export interface AssistantMessage {
  id: string;
  role: "user" | "assistant";
  timestamp: string;
  content: string;
  highlights?: Array<{ text: string; strong?: boolean }>;
  planCard?: {
    title: string;
    totalLabel: string;
    items: AssistantPlanItem[];
  };
}

export interface AssistantConversation {
  id: string;
  title: string;
  messages: AssistantMessage[];
}

export interface AvailabilityDayWindow {
  id: string;
  day: string;
  enabled: boolean;
  startTime: string;
  endTime: string;
  note: string;
}

export interface PersonalCommitment {
  id: string;
  category: string;
  title: string;
  scheduleLabel: string;
}

export interface NotificationSetting {
  id: string;
  title: string;
  description: string;
  defaultEnabled: boolean;
}

export type IntegrationStatus =
  | "Connected"
  | "Not connected"
  | "Unsupported"
  | "Manual import available";

export interface PlatformIntegration {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  status: IntegrationStatus;
  metaLabel: string;
  actionLabel: string;
  actionHref?: string;
  actionVariant: "default" | "outline";
  icon: "play-square" | "graduation-cap" | "book-marked" | "globe";
}

export interface StudyTask {
  id: string;
  title: string;
  courseId: string;
  courseTitle: string;
  durationMinutes: number;
  completed: boolean;
  scheduledDate: string; // ISO YYYY-MM-DD
  priority: PriorityLevel;
}

export interface ScheduleSession {
  id: string;
  date: string; // ISO YYYY-MM-DD
  startTime: string; // HH:mm
  title: string;
  courseId: string;
  courseTitle: string;
  durationMinutes: number;
  status: SessionStatus;
  highlighted?: boolean;
}

export interface ScheduleDay {
  date: string; // ISO YYYY-MM-DD
  dayLetter: string;
  dayNumber: number;
  hasSessions: boolean;
  isPast?: boolean;
}

export interface DashboardStat {
  id: string;
  label: string;
  value: string;
  description: string;
  icon: "book-open" | "trending-up" | "clock" | "calendar";
}

export interface AiRecommendation {
  title: string;
  subtitle: string;
  message: string;
  ctaLabel: string;
  ctaHref: string;
}

export interface UpcomingDeadline {
  id: string;
  courseId: string;
  courseTitle: string;
  priority: "Urgent" | "Medium";
  dueDateLabel: string;
  daysLeft: number;
  progress: number;
}
