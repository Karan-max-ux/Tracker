"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import { AI_RECOMMENDATION, UPCOMING_DEADLINES } from "@/data/mock/dashboard";
import { useCourses } from "@/hooks/use-courses";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import {
  formatShortDateBadge,
  formatWeekRangeLabel,
  getDurationMinutes,
  getLocalWeekDates,
} from "@/lib/date";
import { getSessionsForDate, getSessionsForWeek } from "@/lib/study-session-service";
import { isTaskToday } from "@/lib/task-service";
import type { DashboardStat } from "@/types";
import { AiRecommendationCard } from "./ai-recommendation-card";
import { CourseProgressCard } from "./course-progress-card";
import { StatCard } from "./stat-card";
import { TodaysTasksCard } from "./todays-tasks-card";
import { UpcomingDeadlinesCard } from "./upcoming-deadlines-card";
import { WeeklyScheduleCard } from "./weekly-schedule-card";

function formatTargetDuration(totalMinutes: number): string {
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${String(mins).padStart(2, "0")}m`;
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
  const activeToday = todayDate || sessionTodayDate;
  const dateBadge = activeToday ? formatShortDateBadge(activeToday) : undefined;

  const weekDates = useMemo(
    () => (activeToday ? getLocalWeekDates(activeToday) : []),
    [activeToday],
  );
  const weekRangeLabel = useMemo(
    () => formatWeekRangeLabel(weekDates),
    [weekDates],
  );
  const weekSessions = useMemo(
    () => getSessionsForWeek(sessions, weekDates),
    [sessions, weekDates],
  );
  const todaysPlannedMinutes = useMemo(() => {
    if (!activeToday) return 0;
    return getSessionsForDate(sessions, activeToday)
      .filter((session) => session.status !== "Cancelled")
      .reduce(
        (sum, session) =>
          sum + getDurationMinutes(session.startTime, session.endTime),
        0,
      );
  }, [sessions, activeToday]);
  const upcomingScheduledSessions = useMemo(() => {
    if (!activeToday) return [];
    return sessions.filter(
      (session) =>
        session.status === "Scheduled" && session.date > activeToday,
    );
  }, [sessions, activeToday]);

  const stats: DashboardStat[] = useMemo(
    () => [
      {
        id: "active-courses",
        label: "Active Courses",
        value: String(courseSummary.activeCourses),
        description: "Currently learning",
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
        description: "Estimated study time",
        icon: "clock",
      },
      {
        id: "todays-target",
        label: "Today's Target",
        value: activeToday ? formatTargetDuration(todaysPlannedMinutes) : "—",
        description: "Planned study duration",
        icon: "calendar",
      },
    ],
    [courseSummary, activeToday, todaysPlannedMinutes],
  );

  const todaysTasks = useMemo(
    () =>
      todayDate
        ? tasks.filter((task) => isTaskToday(task, todayDate))
        : [],
    [tasks, todayDate],
  );

  const displayedCourses = useMemo(() => {
    const active = courses.filter((course) => course.status === "In Progress");
    if (active.length >= 4) return active.slice(0, 4);
    const others = courses.filter((course) => course.status !== "In Progress");
    return [...active, ...others].slice(0, 4);
  }, [courses]);

  const liveDeadlines = useMemo(
    () =>
      UPCOMING_DEADLINES.filter((deadline) =>
        courses.some((course) => course.id === deadline.courseId),
      ).map((deadline) => {
        const matched = courses.find(
          (course) => course.id === deadline.courseId,
        );
        return matched
          ? {
              ...deadline,
              courseTitle: matched.title,
              progress: matched.progress,
            }
          : deadline;
      }),
    [courses],
  );

  return (
    <>
      <PageHeader
        title="Good morning!"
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

      {/* Row 2: Course Progress & AI Recommendation + Upcoming Deadlines */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <CourseProgressCard courses={displayedCourses} />
        <div className="lg:col-span-5 flex flex-col gap-6">
          <AiRecommendationCard recommendation={AI_RECOMMENDATION} />
          <UpcomingDeadlinesCard deadlines={liveDeadlines} />
        </div>
      </section>
    </>
  );
}
