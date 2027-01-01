import Link from "next/link";
import {
  CheckCircle2,
  Code2,
  Cpu,
  GitBranch,
  Globe,
  Terminal,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { usePreferences } from "@/hooks/use-preferences";
import {
  formatCourseDurationMetric,
  getCourseActionLabel,
  getCourseBadgeText,
  getCourseDurationDetails,
} from "@/lib/course-service";
import { formatDateWithPreference } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { CourseIconName } from "@/types";
import type { CourseRecord } from "@/types/course";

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
  course: CourseRecord;
  onRequestDelete: (course: CourseRecord) => void;
}

export function CourseCard({ course, onRequestDelete }: CourseCardProps) {
  const { preferences } = usePreferences();
  const Icon = COURSE_ICON_MAP[course.icon ?? "code-2"];
  const badgeText = getCourseBadgeText(course);
  const isUrgent = badgeText === "Urgent";
  const isCompleted = course.status === "Completed";
  const isNotStarted = course.status === "Not Started";
  const actionLabel = getCourseActionLabel(course);

  const details = getCourseDurationDetails(course);
  const progressMetaLabel =
    details.totalState === "all-unknown"
      ? `${details.completedLessons} / ${details.totalLessons} lessons · Duration unknown`
      : `${formatCourseDurationMetric(details.remainingDuration, details.remainingState, "hours-compact")} left of ${formatCourseDurationMetric(details.totalDuration, details.totalState, "hours-compact")}`;
  const datePrefix = isCompleted ? "Finished" : "Target";
  const formattedDate = formatDateWithPreference(
    course.targetDate,
    preferences.dateFormat,
  );

  return (
    <article className="bg-surface border border-border rounded-md p-5 flex flex-col justify-between gap-4 hover:border-border-strong transition-colors duration-[120ms] ease-out">
      <div className="flex flex-col gap-3">
        {/* Subtle thumbnail header */}
        <div className="h-24 rounded bg-surface-subtle border border-border flex items-center justify-between px-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded bg-surface border border-border flex items-center justify-center shrink-0">
              <Icon
                className="w-4 h-4 text-on-surface stroke-[1.75]"
                aria-hidden="true"
              />
            </div>
            <span className="text-label-sm text-secondary truncate">
              {course.platform}
            </span>
          </div>
          <button
            type="button"
            onClick={() => onRequestDelete(course)}
            aria-label={`Delete ${course.title}`}
            title={`Delete ${course.title}`}
            className="p-1.5 rounded text-secondary hover:text-on-surface hover:bg-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
          >
            <Trash2 className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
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
              {progressMetaLabel}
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
            {datePrefix}: {formattedDate}
          </span>
          <Link
            href={`/courses/${course.id}`}
            className="text-on-surface hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            {actionLabel}
          </Link>
        </div>
      </div>
    </article>
  );
}
