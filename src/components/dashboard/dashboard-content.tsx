"use client";

import { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import {
  computeDashboardRecommendation,
  computeUpcomingCourseDeadlines,
} from "@/lib/course-service";
import {
  formatShortDateBadge,
  formatWeekRangeLabel,
  getDurationMinutes,
  getLocalWeekDates,
} from "@/lib/date";
import {
  getSessionsForDate,
  getSessionsForWeek,
} from "@/lib/study-session-service";
import { isTaskToday } from "@/lib/task-service";
import {
  getLocalGreeting,
  getUpcomingSessionsIncludingToday,
} from "@/lib/workspace-ui-helpers";
import type { DashboardStat } from "@/types";
import { AiRecommendationCard } from "./ai-recommendation-card";
import { CourseProgressCard } from "./course-progress-card";
import { StatCard } from "./stat-card";
import { TodaysTasksCard } from "./todays-tasks-card";
import { UpcomingDeadlinesCard } from "./upcoming-deadlines-card";
import { WeeklyScheduleCard } from "./weekly-schedule-card";

function formatTargetDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
}

const subscribeClock = (onStoreChange: () => void) => {
  const timer = window.setInterval(onStoreChange, 60_000);
  return () => window.clearInterval(timer);
};

function getLocalTimeSnapshot(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function DashboardContent() {
  const { courses, summary: courseSummary, getCourse } = useCourses();
  const {
    tasks,
    summary: taskSummary,
    todayDate,
    toggleTaskCompletion,
  } = useTasks();
  const { sessions, todayDate: sessionTodayDate } = useStudySessions();
  const { preferences } = usePreferences();

  const currentTimeHHmm = useSyncExternalStore(
    subscribeClock,
    getLocalTimeSnapshot,
    () => "",
  );
  const currentHour = currentTimeHHmm
    ? Number(currentTimeHHmm.slice(0, 2))
    : null;
  const greeting = getLocalGreeting(currentHour);

  const activeToday = todayDate || sessionTodayDate;
  const dateBadge = activeToday ? formatShortDateBadge(activeToday) : undefined;

  const weekDates = useMemo(
    () =>
      activeToday
        ? getLocalWeekDates(activeToday, preferences.weekStartDay)
        : [],
    [activeToday, preferences.weekStartDay],
  );
  const weekRangeLabel = useMemo(
    () => formatWeekRangeLabel(weekDates),
    [weekDates],
  );
  const weekSessions = useMemo(
    () => getSessionsForWeek(sessions, weekDates),
    [sessions, weekDates],
  );

  const { todaysPlannedMinutes, todaysCompletedMinutes } = useMemo(() => {
    if (!activeToday) {
      return { todaysPlannedMinutes: 0, todaysCompletedMinutes: 0 };
    }
    const todaySessions = getSessionsForDate(sessions, activeToday);
    let planned = 0;
    let completed = 0;
    for (const session of todaySessions) {
      if (session.status === "Cancelled") continue;
      const duration = getDurationMinutes(session.startTime, session.endTime);
      planned += duration;
      if (session.status === "Completed") {
        completed += duration;
      }
    }
    return {
      todaysPlannedMinutes: planned,
      todaysCompletedMinutes: completed,
    };
  }, [sessions, activeToday]);

  const upcomingScheduledSessions = useMemo(
    () =>
      getUpcomingSessionsIncludingToday(
        sessions,
        activeToday,
        currentTimeHHmm,
      ),
    [sessions, activeToday, currentTimeHHmm],
  );

  const stats: DashboardStat[] = useMemo(
    () => [
      {
        id: "active-courses",
        label: "Active Courses",
        value: String(courseSummary.activeCourses),
        description: `${courseSummary.totalCourses} total · ${courseSummary.completedCourses} completed`,
        icon: "book-open",
      },
      {
        id: "overall-progress",
        label: "Overall Progress",
        value: `${courseSummary.overallProgress}%`,
        description: "Across all courses",
        icon: "trending-up",
      },
      {
        id: "remaining-workload",
        label: "Remaining Workload",
        value: `${courseSummary.activeRemainingHours}h`,
        description: "Active courses remaining",
        icon: "clock",
      },
      {
        id: "todays-target",
        label: "Today's Target",
        value: formatTargetDuration(preferences.dailyTargetMinutes),
        description: activeToday
          ? `Planned ${formatTargetDuration(todaysPlannedMinutes)} · Done ${formatTargetDuration(todaysCompletedMinutes)}`
          : "Daily study goal",
        icon: "calendar",
      },
    ],
    [
      courseSummary,
      preferences.dailyTargetMinutes,
      activeToday,
      todaysPlannedMinutes,
      todaysCompletedMinutes,
    ],
  );

  const todaysTasks = useMemo(
    () =>
      activeToday
        ? tasks.filter((task) => isTaskToday(task, activeToday))
        : [],
    [tasks, activeToday],
  );

  const activeCourses = useMemo(
    () =>
      courses.filter((course) => course.status === "In Progress").slice(0, 4),
    [courses],
  );

  const recommendation = useMemo(
    () =>
      computeDashboardRecommendation(
        courses,
        preferences.preferredSessionMinutes,
      ),
    [courses, preferences.preferredSessionMinutes],
  );

  const liveDeadlines = useMemo(
    () =>
      computeUpcomingCourseDeadlines(
        courses,
        activeToday,
        30,
        preferences.dateFormat,
      ),
    [courses, activeToday, preferences.dateFormat],
  );

  return (
    <>
      <PageHeader
        title={greeting}
        dateBadge={dateBadge}
        description="Here's your learning overview for today."
        actions={
          <Link href="/courses/new" className={buttonVariants()}>
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Course</span>
          </Link>
        }
      />

      {/* Overview Statistics */}
      <section
        aria-label="Learning overview metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {stats.map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </section>

      {/* Row 1: Today's Tasks & Weekly Schedule */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <TodaysTasksCard
          tasks={todaysTasks}
          upcomingCount={taskSummary.upcomingCount}
          pendingCount={taskSummary.pending + taskSummary.inProgress}
          overdueCount={taskSummary.overdue}
          onToggleTask={toggleTaskCompletion}
          resolveCourseTitle={(id) => getCourse(id)?.title}
        />
        <WeeklyScheduleCard
          rangeLabel={weekRangeLabel}
          weekDates={weekDates}
          todayDate={activeToday}
          sessions={weekSessions}
          upcomingSessions={upcomingScheduledSessions}
          resolveCourseTitle={(id) => getCourse(id)?.title}
        />
      </section>

      {/* Row 2: Course Progress & Study Focus + Upcoming Deadlines */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <CourseProgressCard courses={activeCourses} />
        <div className="lg:col-span-5 flex flex-col gap-6">
          <AiRecommendationCard recommendation={recommendation} />
          <UpcomingDeadlinesCard deadlines={liveDeadlines} />
        </div>
      </section>
    </>
  );
}
