"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BookX,
  CheckCircle2,
  Edit2,
  ExternalLink,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Progress } from "@/components/ui/progress";
import {
  StoreErrorBanner,
  StoreLoadingState,
} from "@/components/ui/store-status-notice";
import { useCourses } from "@/hooks/use-courses";
import { useStorageMode } from "@/hooks/use-storage-mode";
import { usePreferences } from "@/hooks/use-preferences";
import { useTasks } from "@/hooks/use-tasks";
import {
  formatCourseDurationMetric,
  formatShortTargetDate,
  getCourseBadgeText,
  getCourseDurationDetails,
  getCourseLessonCounts,
} from "@/lib/course-service";
import { formatDateWithPreference } from "@/lib/date";
import {
  computeRecommendedDailyStudy,
  isSafeExternalHttpUrl,
} from "@/lib/workspace-ui-helpers";
import { cn } from "@/lib/utils";
import type { UpdateCourseInput } from "@/types/course";
import { CourseModuleList } from "./course-module-list";
import { EditCourseDialog } from "./edit-course-dialog";

interface CourseDetailsViewProps {
  courseId: string;
}

export function CourseDetailsView({ courseId }: CourseDetailsViewProps) {
  const router = useRouter();
  const { preferences } = usePreferences();
  const { todayDate } = useTasks();
  const storageMode = useStorageMode();
  const {
    courses,
    getCourse,
    fetchCourse,
    isHydrated,
    isLoading,
    loadError,
    storageError,
    reload,
    clearStorageError,
    updateCourse,
    deleteCourse,
    addModule,
    deleteModule,
    addLesson,
    deleteLesson,
    toggleLesson,
  } = useCourses();
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [lookupResolvedFor, setLookupResolvedFor] = useState<string | null>(
    null,
  );

  const course = getCourse(courseId);

  // Support old course links (/courses/<slug> or /courses/<clientId>) in DB mode
  useEffect(() => {
    if (storageMode !== "database" || isLoading || course) return;
    if (lookupResolvedFor === courseId) return;
    let cancelled = false;
    void fetchCourse(courseId).finally(() => {
      if (!cancelled) setLookupResolvedFor(courseId);
    });
    return () => {
      cancelled = true;
    };
  }, [storageMode, isLoading, course, courseId, lookupResolvedFor, fetchCourse]);

  if (loadError && !course) {
    return (
      <StoreErrorBanner message={loadError} onRetry={() => void reload()} />
    );
  }

  const isResolvingLink =
    storageMode === "database" && !course && lookupResolvedFor !== courseId;

  if ((!isHydrated || isResolvingLink) && !course) {
    return <StoreLoadingState label="Loading course..." />;
  }

  if (!course) {
    return (
      <Card className="p-12 items-center text-center gap-3">
        <div className="w-10 h-10 rounded-full bg-surface-subtle border border-border flex items-center justify-center">
          <BookX
            className="w-5 h-5 text-secondary stroke-[1.75]"
            aria-hidden="true"
          />
        </div>
        <h1 className="font-headline text-headline-md text-on-surface">
          Course not found
        </h1>
        <p className="text-body-md text-text-secondary max-w-md">
          No course matches the identifier{" "}
          <span className="font-mono text-mono-sm text-on-surface">
            {courseId}
          </span>
          .
        </p>
        <Link
          href="/courses"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          <span>Back to My Courses</span>
        </Link>
      </Card>
    );
  }

  const counts = getCourseLessonCounts(course);
  const durationDetails = getCourseDurationDetails(course);
  const badgeText = getCourseBadgeText(course);
  const isUrgent = badgeText === "Urgent";
  const isNotStarted = course.status === "Not Started";
  const totalDurationText = formatCourseDurationMetric(
    durationDetails.totalDuration,
    durationDetails.totalState,
    "hours-fixed",
  );
  const completedDurationText = formatCourseDurationMetric(
    durationDetails.completedDuration,
    durationDetails.completedState,
    "hours-fixed",
  );
  const remainingDurationText = formatCourseDurationMetric(
    durationDetails.remainingDuration,
    durationDetails.remainingState,
    "hours-fixed",
  );
  const remainingLabelText =
    durationDetails.remainingState === "all-unknown"
      ? "Duration unknown"
      : formatCourseDurationMetric(
          durationDetails.remainingDuration,
          durationDetails.remainingState,
          "label",
        );
  const formattedTargetDate = formatDateWithPreference(
    course.targetDate,
    preferences.dateFormat,
  );
  const shortTargetDate = formatShortTargetDate(course.targetDate);
  const safeCourseUrl = isSafeExternalHttpUrl(course.courseUrl)
    ? course.courseUrl.trim()
    : null;
  const recommendedDailyLabel = computeRecommendedDailyStudy(course, todayDate);

  async function handleSaveEdit(patch: UpdateCourseInput) {
    const ok = await updateCourse(course!.id, patch);
    if (!ok) {
      setSaveMessage(null);
      return;
    }
    setEditOpen(false);
    setSaveMessage("Course details updated.");
  }

  async function handleConfirmDelete() {
    const ok = await deleteCourse(course!.id);
    if (!ok) return;
    setConfirmDeleteOpen(false);
    router.push("/courses");
  }

  return (
    <>
      {storageError && (
        <StoreErrorBanner
          message={storageError}
          onRetry={() => clearStorageError()}
        />
      )}
      {saveMessage && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-border flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{saveMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveMessage(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Course Header */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex flex-col gap-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-headline text-headline-lg text-on-surface">
              {course.title}
            </h1>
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
          {course.description && (
            <p className="text-body-sm text-text-secondary max-w-2xl">
              {course.description}
            </p>
          )}
          {safeCourseUrl && (
            <a
              href={safeCourseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex self-start items-center gap-1.5 text-label-sm text-on-surface hover:underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              <span>Open course</span>
              <ExternalLink
                className="w-3.5 h-3.5 stroke-[1.75]"
                aria-hidden="true"
              />
            </a>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setSaveMessage(null);
              setEditOpen(true);
            }}
            className="px-3.5 py-2"
          >
            <Edit2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Edit</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmDeleteOpen(true)}
            className="px-3.5 py-2"
          >
            <Trash2 className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Delete</span>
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
            {totalDurationText}
          </span>
        </div>
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Completed</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {completedDurationText}
          </span>
        </div>
        <div className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Remaining</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {remainingDurationText}
          </span>
        </div>
        <div className="col-span-2 md:col-span-1 bg-surface border border-border rounded-md p-4 flex flex-col gap-1">
          <span className="text-label-sm text-text-secondary">Target Date</span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {shortTargetDate}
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
                {counts.completedLessons} / {counts.totalLessons} lessons ·{" "}
                {counts.remainingLessons} remaining ({remainingLabelText})
              </span>
            </div>
            <Progress
              value={course.progress}
              label={`Curriculum progress: ${course.progress}%`}
              className="h-2"
            />
          </Card>

          <CourseModuleList
            modules={course.modules}
            onToggleLesson={(moduleId, lessonId) =>
              void toggleLesson(course.id, moduleId, lessonId)
            }
            onAddModule={(title) => void addModule(course.id, title)}
            onDeleteModule={(moduleId) => void deleteModule(course.id, moduleId)}
            onAddLesson={(moduleId, input) =>
              void addLesson(course.id, moduleId, input)
            }
            onDeleteLesson={(moduleId, lessonId) =>
              void deleteLesson(course.id, moduleId, lessonId)
            }
          />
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
                <span className="text-on-surface font-medium tabular-nums text-right">
                  {recommendedDailyLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Remaining workload</span>
                <span className="text-on-surface font-medium tabular-nums">
                  {remainingLabelText}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">
                  Estimated completion
                </span>
                <span className="text-on-surface font-medium tabular-nums">
                  {course.schedule?.estimatedCompletion ?? formattedTargetDate}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-text-secondary">Current target date</span>
                <span className="text-on-surface font-medium tabular-nums">
                  {formattedTargetDate}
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
            {course.assignments && course.assignments.length > 0 ? (
              <div className="flex flex-col gap-2.5">
                {course.assignments.map((assignment) => (
                  <div
                    key={assignment.id}
                    className={cn(
                      "p-3 rounded border border-border flex items-center justify-between gap-2",
                      assignment.highlighted
                        ? "bg-surface-subtle"
                        : "bg-surface",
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
            ) : (
              <p className="text-body-sm text-text-secondary">
                No assignments or revision check-ins scheduled for this course
                yet.
              </p>
            )}
          </Card>
        </div>
      </section>

      {editOpen && (
        <EditCourseDialog
          course={course}
          existingCourses={courses}
          onSave={handleSaveEdit}
          onClose={() => setEditOpen(false)}
        />
      )}

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete course?"
        description={`This will permanently remove "${course.title}" and all of its modules and lesson progress from your browser.`}
        confirmLabel="Delete Course"
        onConfirm={handleConfirmDelete}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </>
  );
}
