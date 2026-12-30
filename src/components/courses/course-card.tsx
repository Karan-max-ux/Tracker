import Link from "next/link";
import {
  CheckCircle2,
  Code2,
  Cpu,
  GitBranch,
  Globe,
  MoreVertical,
  Terminal,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import type { Course, CourseIconName } from "@/types";

const COURSE_ICON_MAP: Record<
  CourseIconName,
  React.ComponentType<{ className?: string }>
> = {
  "code-2": Code2,
  globe: Globe,
  "git-branch": GitBranch,
  terminal: Terminal,
  "check-circle-2": CheckCircle2,
  cpu: Cpu,
};

interface CourseCardProps {
  course: Course;
}

export function CourseCard({ course }: CourseCardProps) {
  const Icon = COURSE_ICON_MAP[course.icon ?? "code-2"];
  const badgeText = course.badgeLabel ?? course.status;
  const isUrgent = badgeText === "Urgent";
  const isCompleted = course.status === "Completed";
  const isNotStarted = course.status === "Not Started";

  return (
    <article className="bg-surface border border-border rounded-md p-5 flex flex-col justify-between gap-4 hover:border-border-strong transition-colors duration-[120ms] ease-out">
      <div className="flex flex-col gap-3">
        {/* Subtle thumbnail header */}
        <div className="h-24 rounded bg-surface-subtle border border-border flex items-center justify-between px-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded bg-surface border border-border flex items-center justify-center shrink-0">
              <Icon
                className="w-4 h-4 text-on-surface stroke-[1.75]"
                aria-hidden="true"
              />
            </div>
            <span className="text-label-sm text-secondary">
              {course.platform}
            </span>
          </div>
          <button
            type="button"
            aria-label={`Options for ${course.title}`}
            className="p-1.5 rounded text-secondary hover:text-on-surface hover:bg-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <MoreVertical className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        {/* Title & Status */}
        <div className="flex items-start justify-between gap-2">
          <Link
            href={`/courses/${course.id}`}
            className="font-title text-title-md text-on-surface hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            {course.title}
          </Link>
          <Badge
            variant={isUrgent ? "default" : isNotStarted ? "outline" : "subtle"}
            className={cn(isCompleted && "text-on-surface")}
          >
            {badgeText}
          </Badge>
        </div>

        <p className="text-body-sm text-text-secondary">
          {course.category} · {course.instructor}
        </p>
      </div>

      {/* Progress & Footer */}
      <div className="flex flex-col gap-3 pt-3 border-t border-border">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-label-sm">
            <span className="text-text-secondary tabular-nums">
              {course.remainingHours}h left of {course.totalHours}h
            </span>
            <span className="text-on-surface tabular-nums font-medium">
              {course.progress}%
            </span>
          </div>
          <Progress
            value={course.progress}
            label={`${course.title} progress: ${course.progress}%`}
          />
        </div>

        <div className="flex items-center justify-between text-label-sm text-text-secondary">
          <span className="tabular-nums">
            {course.datePrefix ?? "Target"}: {course.targetDateLabel}
          </span>
          <Link
            href={`/courses/${course.id}`}
            className="text-on-surface hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            {course.actionLabel ?? "Open"}
          </Link>
        </div>
      </div>
    </article>
  );
}
