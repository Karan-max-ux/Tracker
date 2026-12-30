import Link from "next/link";
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { buttonVariants } from "@/components/ui/button";
import {
  AI_RECOMMENDATION,
  DASHBOARD_STATS,
  UPCOMING_DEADLINES,
} from "@/data/mock/dashboard";
import { ACTIVE_COURSES } from "@/data/mock/courses";
import {
  WEEKLY_RANGE_LABEL,
  WEEKLY_SCHEDULE_DAYS,
  WEEKLY_SESSIONS,
} from "@/data/mock/schedule";
import { TODAY_ISO_DATE, TODAY_TASKS } from "@/data/mock/tasks";
import { formatShortDateBadge } from "@/lib/date";
import { AiRecommendationCard } from "./ai-recommendation-card";
import { CourseProgressCard } from "./course-progress-card";
import { StatCard } from "./stat-card";
import { TodaysTasksCard } from "./todays-tasks-card";
import { UpcomingDeadlinesCard } from "./upcoming-deadlines-card";
import { WeeklyScheduleCard } from "./weekly-schedule-card";

export function DashboardContent() {
  const dateBadge = formatShortDateBadge(TODAY_ISO_DATE);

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
        {DASHBOARD_STATS.map((stat) => (
          <StatCard key={stat.id} stat={stat} />
        ))}
      </section>

      {/* Row 1: Today's Tasks & Weekly Schedule */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <TodaysTasksCard initialTasks={TODAY_TASKS} />
        <WeeklyScheduleCard
          rangeLabel={WEEKLY_RANGE_LABEL}
          days={WEEKLY_SCHEDULE_DAYS}
          sessions={WEEKLY_SESSIONS}
          initialSelectedDate={TODAY_ISO_DATE}
        />
      </section>

      {/* Row 2: Course Progress & AI Recommendation + Upcoming Deadlines */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <CourseProgressCard courses={ACTIVE_COURSES} />
        <div className="lg:col-span-5 flex flex-col gap-6">
          <AiRecommendationCard recommendation={AI_RECOMMENDATION} />
          <UpcomingDeadlinesCard deadlines={UPCOMING_DEADLINES} />
        </div>
      </section>
    </>
  );
}
