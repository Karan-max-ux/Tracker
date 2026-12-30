import type {
  CourseAssignment,
  CourseIconName,
  CoursePlatform,
  CourseScheduleSummary,
  CourseStatus,
  LessonType,
  PriorityLevel,
} from "./index";

export interface LessonRecord {
  id: string;
  title: string;
  chapter?: string; // Optional chapter grouping inside a module (backward-compatible)
  duration: number; // minutes (0 when durationKnown is false)
  durationKnown?: boolean; // undefined or true means duration is known; false preserves unknown duration
  externalId?: string; // e.g. YouTube video ID
  sourceUrl?: string; // e.g. https://www.youtube.com/watch?v=...
  completed: boolean;
  completedAt: string | null; // ISO timestamp
  type: LessonType;
  statusLabel?: string;
}

export interface ModuleRecord {
  id: string;
  title: string;
  order: number;
  defaultOpen?: boolean;
  lessons: LessonRecord[];
}

export interface CourseRecord {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  platform: CoursePlatform;
  courseUrl: string;
  thumbnail: string;
  instructor: string;
  totalDuration: number; // minutes
  completedDuration: number; // minutes
  progress: number; // 0 - 100
  status: CourseStatus;
  priority: PriorityLevel;
  targetDate: string; // ISO YYYY-MM-DD
  createdAt: string; // ISO timestamp
  icon: CourseIconName;
  isUrgent?: boolean;
  modules: ModuleRecord[];
  schedule?: CourseScheduleSummary;
  assignments?: CourseAssignment[];
}

export interface CreateLessonInput {
  title: string;
  chapter?: string;
  duration: number; // minutes (ignored/0 when durationKnown is false)
  durationKnown?: boolean;
  externalId?: string;
  sourceUrl?: string;
  type?: LessonType;
}

export interface CreateModuleInput {
  title: string;
  lessons?: CreateLessonInput[];
}

export interface CreateCourseInput {
  title: string;
  description: string;
  platform: CoursePlatform;
  courseUrl?: string;
  thumbnail?: string;
  instructor?: string;
  category?: string;
  estimatedHours?: number;
  targetDate?: string;
  priority?: PriorityLevel;
  modules?: CreateModuleInput[];
}

export interface UpdateCourseInput {
  title?: string;
  description?: string;
  platform?: CoursePlatform;
  courseUrl?: string;
  instructor?: string;
  category?: string;
  priority?: PriorityLevel;
  targetDate?: string;
  status?: CourseStatus;
  totalDuration?: number; // minutes (used when course has no lessons)
}

export interface ComputedCourseStats {
  totalDuration: number; // minutes
  completedDuration: number; // minutes
  remainingDuration: number; // minutes
  totalLessons: number;
  completedLessons: number;
  progress: number; // 0 - 100
  status: CourseStatus;
}

export interface WorkspaceCourseSummary {
  totalCourses: number;
  activeCourses: number;
  completedCourses: number;
  totalRemainingHours: number;
  activeRemainingHours: number;
  overallProgress: number;
}
