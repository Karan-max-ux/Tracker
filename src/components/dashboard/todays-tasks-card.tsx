"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, MoreHorizontal } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { formatMinutes } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { StudyTask } from "@/types";

interface TodaysTasksCardProps {
  initialTasks: StudyTask[];
}

export function TodaysTasksCard({ initialTasks }: TodaysTasksCardProps) {
  const [tasks, setTasks] = useState<StudyTask[]>(initialTasks);

  const completedCount = tasks.filter((task) => task.completed).length;
  const totalCount = tasks.length;
  const progressPercent =
    totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;

  function toggleTask(taskId: string) {
    setTasks((prev) =>
      prev.map((task) =>
        task.id === taskId ? { ...task, completed: !task.completed } : task,
      ),
    );
  }

  return (
    <Card className="lg:col-span-7">
      <CardHeader>
        <div className="flex items-center gap-2.5">
          <CardTitle>Today&apos;s Tasks</CardTitle>
          <Badge variant="pill" aria-live="polite">
            {completedCount} / {totalCount}
          </Badge>
        </div>
        <Link
          href="/tasks"
          className="text-label-md text-text-secondary hover:text-on-surface inline-flex items-center gap-1 transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
        >
          <span>View All</span>
          <ArrowRight className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
        </Link>
      </CardHeader>

      <Progress
        value={progressPercent}
        label={`Today's tasks completion: ${completedCount} of ${totalCount}`}
      />

      <div className="divide-y divide-border">
        {tasks.map((task) => (
          <div
            key={task.id}
            className="py-3 flex items-center justify-between gap-3 first:pt-2 last:pb-1"
            data-completed={task.completed}
          >
            <label className="flex items-start gap-3 cursor-pointer min-w-0 flex-1">
              <Checkbox
                checked={task.completed}
                onCheckedChange={() => toggleTask(task.id)}
                className="mt-0.5"
                aria-label={`Mark ${task.title} as ${
                  task.completed ? "incomplete" : "complete"
                }`}
              />
              <div className="flex flex-col min-w-0">
                <span
                  className={cn(
                    "text-body-md transition-colors duration-[120ms]",
                    task.completed
                      ? "text-text-secondary line-through"
                      : "text-on-surface",
                  )}
                >
                  {task.title}
                </span>
                <span className="text-body-sm text-text-secondary truncate">
                  {task.courseTitle}
                </span>
              </div>
            </label>
            <div className="flex items-center gap-3 shrink-0">
              <span className="text-label-sm text-text-secondary tabular-nums">
                {formatMinutes(task.durationMinutes)}
              </span>
              <button
                type="button"
                aria-label={`Options for ${task.title}`}
                className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
              >
                <MoreHorizontal
                  className="w-4 h-4 stroke-[1.75]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
