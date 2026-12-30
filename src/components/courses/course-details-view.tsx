import Link from "next/link";
import { Edit2, MoreHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { Course, CourseDetail } from "@/types";
import { CourseModuleList } from "./course-module-list";

interface CourseDetailsViewProps {
  course: Course;
  detail: CourseDetail;
}

export function CourseDetailsView({ course, detail }: CourseDetailsViewProps) {
  const remainingLessons = course.totalLessons - course.completedLessons;
  const badgeText = course.badgeLabel ?? course.status;
  const isUrgent = badgeText === "Urgent";
  const isNotStarted = course.status === "Not Started";

  return (
    <>
      {/* Course Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-headline text-headline-lg text-on-surface">
              {course.title}
            </h2>
            <Badge
              variant={isUrgent ? "default" : isNotStarted ? "outline" : "subtle"}
            >
              {badgeText}
            </Badge>
          </div>
          <p className="text-body-md text-text-secondary">
            {course.platform} · {course.category} · Instructor:{" "}
            {course.instructor}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" className="px-3.5 py-2">
            <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Edit</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="More course actions"
          >
            <MoreHorizontal
              className="w-4 h-4 stroke-[1.75]"
              aria-hidden="true"
            />
          </Button>
        </div>
      </section>

      {/* Overview Cards */}
      <section
        aria-label="Course overview metrics"
        className="grid grid-cols-2 md:grid-cols-5 gap-4"
      >
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">
            Overall Progress
          </span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {course.progress}%
          </span>
        </div>
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">
            Total Duration
          </span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {course.totalHours.toFixed(1)}h
          </span>
        </div>
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Completed</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {detail.completedHours.toFixed(1)}h
          </span>
        </div>
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Remaining</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {course.remainingHours.toFixed(1)}h
          </span>
        </div>
        <div className="col-span-2 md:col-span-1 bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Target Date</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {course.shortTargetDateLabel ?? course.targetDateLabel}
          </span>
        </div>
      </section>

      {/* Main Two-Column Content */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Curriculum Progress & Modules (8 cols) */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <Card className="gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Curriculum Progress</CardTitle>
              <span className="text-label-md text-text-secondary tabular-nums">
                {course.completedLessons} / {course.totalLessons} lessons ·{" "}
                {remainingLessons} remaining ({course.remainingHours.toFixed(1)}
                h)
              </span>
            </div>
            <Progress
              value={course.progress}
              label={`Curriculum progress: ${course.progress}%`}
              className="h-2"
            />
          </Card>

          <CourseModuleList modules={detail.modules} />
        </div>

        {/* Right: Course Schedule & Assignments (4 cols) */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          <Card>
            <CardTitle>Course Schedule</CardTitle>
            <div className="flex flex-col gap-3 text-body-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">
                  Recommended daily study
                </span>
                <span className="text-on-surface font-medium tabular-nums">
                  {detail.schedule.recommendedDaily}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Remaining workload</span>
                <span className="text-on-surface font-medium tabular-nums">
                  {detail.schedule.remainingWorkload}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">
                  Estimated completion
                </span>
                <span className="text-on-surface font-medium tabular-nums">
                  {detail.schedule.estimatedCompletion}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Current target date</span>
                <span className="text-on-surface font-medium tabular-nums">
                  {detail.schedule.currentTargetDate}
                </span>
              </div>
            </div>
            <Link
              href="/calendar"
              className={cn(
                buttonVariants({ variant: "outline" }),
                "w-full text-center px-3.5 py-2",
              )}
            >
              Reschedule Sessions
            </Link>
          </Card>

          <Card>
            <CardTitle>Assignments &amp; Revision</CardTitle>
            <div className="flex flex-col gap-2.5">
              {detail.assignments.map((assignment) => (
                <div
                  key={assignment.id}
                  className={cn(
                    "p-3 rounded border border-border flex items-center justify-between gap-2",
                    assignment.highlighted ? "bg-surface-subtle" : "bg-surface",
                  )}
                >
                  <div className="flex flex-col min-w-0">
                    <span
                      className={cn(
                        "text-label-md truncate",
                        assignment.completed
                          ? "text-text-secondary line-through"
                          : assignment.highlighted
                            ? "text-on-surface-subtle"
                            : "text-on-surface",
                      )}
                    >
                      {assignment.title}
                    </span>
                    <span
                      className={cn(
                        "text-body-sm tabular-nums",
                        assignment.highlighted
                          ? "text-secondary"
                          : "text-text-secondary",
                      )}
                    >
                      {assignment.scheduleLabel}
                    </span>
                  </div>

                  {assignment.statusLabel === "Done" ? (
                    <span className="text-label-sm text-text-secondary shrink-0">
                      Done
                    </span>
                  ) : assignment.statusLabel === "Upcoming" ? (
                    <Badge
                      variant="outline"
                      className="text-on-surface shrink-0"
                    >
                      Upcoming
                    </Badge>
                  ) : (
                    <Badge variant="subtle" className="shrink-0">
                      Revision
                    </Badge>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </section>
    </>
  );
}
