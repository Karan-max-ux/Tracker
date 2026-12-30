"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { formatMinutes } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { TaskRecord } from "@/types/task";

interface TodaysTasksCardProps {
  tasks: TaskRecord[];
  upcomingCount: number;
  pendingCount: number;
  overdueCount?: number;
  onToggleTask: (taskId: string) => void;
  resolveCourseTitle: (courseId: string) => string | undefined;
}

export function TodaysTasksCard({
  tasks,
  upcomingCount,
  pendingCount,
  overdueCount = 0,
  onToggleTask,
  resolveCourseTitle,
}: TodaysTasksCardProps) {
  const completedCount = tasks.filter(
    (task) => task.status === "Completed",
  ).length;
  const totalCount = tasks.length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  return (
    <Card className="lg:col-span-7">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-2.5">
          <CardTitle>Today&apos;s Tasks</CardTitle>
          <Badge variant="pill" aria-live="polite">
            {completedCount} / {totalCount}
          </Badge>
          <span className="text-label-sm text-text-secondary tabular-nums">
            {pendingCount} pending · {upcomingCount} upcoming
            {overdueCount > 0 ? ` · ${overdueCount} overdue` : ""}
          </span>
        </div>
        <Link
          href="/tasks"
          className="text-label-md text-text-secondary hover:text-on-surface inline-flex items-center gap-1 transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm shrink-0"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
        </Link>
      </CardHeader>

      <Progress
        value={progressPercent}
        label={`Today's tasks completion: ${completedCount} of ${totalCount}`}
      />

      {tasks.length > 0 ? (
        <div className="divide-y divide-border">
          {tasks.map((task) => {
            const isCompleted = task.status === "Completed";
            const courseTitle = task.courseId
              ? resolveCourseTitle(task.courseId)
              : undefined;
            const subtitle = courseTitle
              ? courseTitle
              : task.courseId
                ? "Course removed"
                : "No course";

            return (
              <div
                key={task.id}
                className="py-3 flex items-center justify-between gap-3 first:pt-2 last:pb-1"
                data-completed={isCompleted}
              >
                <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
                  <Checkbox
                    checked={isCompleted}
                    onCheckedChange={() => onToggleTask(task.id)}
                    className="mt-0.5"
                    aria-label={`Mark ${task.title} as ${
                      isCompleted ? "pending" : "complete"
                    }`}
                  />
                  <div className="flex flex-col min-w-0">
                    <span
                      className={cn(
                        "text-body-md transition-colors duration-[120ms] truncate",
                        isCompleted
                          ? "text-text-secondary line-through"
                          : "text-on-surface",
                      )}
                    >
                      {task.title}
                    </span>
                    <span className="text-body-sm text-text-secondary truncate">
                      {subtitle}
                    </span>
                  </div>
                </label>

                <div className="flex items-center gap-2 shrink-0">
                  {task.durationMinutes && (
                    <span className="text-label-sm text-text-secondary tabular-nums">
                      {formatMinutes(task.durationMinutes)}
                    </span>
                  )}
                  <Link
                    href="/tasks"
                    className="text-label-sm text-text-secondary hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                  >
                    Manage
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-6 rounded bg-surface-subtle border border-border text-center">
          <p className="text-body-sm text-text-secondary">
            No tasks scheduled for today.{" "}
            <Link href="/tasks" className="text-on-surface underline">
              Add a task
            </Link>{" "}
            to plan your session.
          </p>
        </div>
      )}
    </Card>
  );
}
