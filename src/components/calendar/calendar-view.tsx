"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useAvailability } from "@/hooks/use-availability";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import {
  findSessionCommitmentConflicts,
  getCommitmentSegmentsForDate,
} from "@/lib/availability-service";
import {
  addLocalDays,
  addLocalMonths,
  formatFullDateLabel,
  formatMonthYearLabel,
  formatShortDateBadge,
  formatWeekRangeLabel,
  getLocalDateString,
  getLocalMonthGridDates,
  getLocalWeekDates,
  timeToMinutes,
} from "@/lib/date";
import {
  computeWeekSummary,
  getSessionsForDate,
  getSessionsForWeek,
} from "@/lib/study-session-service";
import { cn } from "@/lib/utils";
import type { CalendarViewMode } from "@/types";
import type {
  CreateStudySessionInput,
  StudySessionMutationResult,
  StudySessionRecord,
  UpdateStudySessionInput,
} from "@/types/study-session";
import { CalendarDayView } from "./calendar-day-view";
import { CalendarMonthView } from "./calendar-month-view";
import { CalendarSidebar } from "./calendar-sidebar";
import { CalendarWeekView } from "./calendar-week-view";
import { SessionDetailDialog } from "./session-detail-dialog";
import { SessionDialog } from "./session-dialog";

const VIEW_TABS: Array<{ id: CalendarViewMode; label: string }> = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

function computeDefaultEndTime(startTime: string): string {
  const startMinutes = timeToMinutes(startTime);
  if (startMinutes < 0) return "10:00";
  const endMinutes = Math.min(startMinutes + 60, 23 * 60 + 59);
  const hh = String(Math.floor(endMinutes / 60)).padStart(2, "0");
  const mm = String(endMinutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function CalendarView() {
  const { courses, getCourse } = useCourses();
  const { tasks, getTask } = useTasks();
  const { config: availabilityConfig } = useAvailability();
  const { preferences } = usePreferences();
  const {
    sessions,
    todayDate,
    storageError,
    clearStorageError,
    createSession,
    updateSession,
    deleteSession,
    completeSession,
    cancelSession,
    reopenSession,
  } = useStudySessions();

  const [view, setView] = useState<CalendarViewMode>("week");
  const [selectedDateOverride, setSelectedDateOverride] = useState<
    string | null
  >(null);

  const [createDefaults, setCreateDefaults] = useState<{
    date: string;
    startTime: string;
    endTime: string;
  } | null>(null);
  const [sessionToViewId, setSessionToViewId] = useState<string | null>(null);
  const [sessionToEdit, setSessionToEdit] = useState<StudySessionRecord | null>(
    null,
  );
  const [sessionToDelete, setSessionToDelete] =
    useState<StudySessionRecord | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const activeDate = selectedDateOverride ?? todayDate;
  const weekDates = useMemo(
    () =>
      activeDate
        ? getLocalWeekDates(activeDate, preferences.weekStartDay)
        : [],
    [activeDate, preferences.weekStartDay],
  );
  const monthGridDates = useMemo(
    () =>
      activeDate
        ? getLocalMonthGridDates(activeDate, preferences.weekStartDay)
        : [],
    [activeDate, preferences.weekStartDay],
  );

  const weekSessions = useMemo(
    () => getSessionsForWeek(sessions, weekDates),
    [sessions, weekDates],
  );
  const daySessions = useMemo(
    () => (activeDate ? getSessionsForDate(sessions, activeDate) : []),
    [sessions, activeDate],
  );
  const weekSummary = useMemo(
    () => computeWeekSummary(sessions, weekDates),
    [sessions, weekDates],
  );
  const dayCommitmentSegments = useMemo(
    () =>
      activeDate
        ? getCommitmentSegmentsForDate(
            availabilityConfig.commitments,
            activeDate,
          )
        : [],
    [availabilityConfig.commitments, activeDate],
  );
  const sessionConflicts = useMemo(
    () =>
      findSessionCommitmentConflicts(sessions, availabilityConfig.commitments),
    [sessions, availabilityConfig.commitments],
  );

  const validCourseIds = useMemo(
    () => new Set(courses.map((course) => course.id)),
    [courses],
  );
  const validTaskIds = useMemo(
    () => new Set(tasks.map((task) => task.id)),
    [tasks],
  );

  const sessionToView = useMemo(
    () =>
      sessionToViewId
        ? sessions.find((item) => item.id === sessionToViewId) ?? null
        : null,
    [sessions, sessionToViewId],
  );

  function handleNavigate(direction: -1 | 1) {
    const base = activeDate || getLocalDateString();
    if (view === "day") {
      setSelectedDateOverride(addLocalDays(base, direction));
    } else if (view === "week") {
      setSelectedDateOverride(addLocalDays(base, direction * 7));
    } else {
      setSelectedDateOverride(addLocalMonths(base, direction));
    }
  }

  function handleToday() {
    setSelectedDateOverride(null);
  }

  function openCreateDialog(date?: string, startTime = "09:00") {
    const targetDate = date || activeDate || getLocalDateString();
    setFeedback(null);
    setCreateDefaults({
      date: targetDate,
      startTime,
      endTime: computeDefaultEndTime(startTime),
    });
  }

  async function handleCreate(
    input: CreateStudySessionInput,
  ): Promise<StudySessionMutationResult> {
    const result = await createSession(input, { validCourseIds, validTaskIds });
    if (result.ok) {
      setCreateDefaults(null);
      setSelectedDateOverride(result.session.date);
      setFeedback(`Scheduled "${result.session.title}".`);
    }
    return result;
  }

  async function handleUpdate(
    sessionId: string,
    patch: UpdateStudySessionInput,
  ): Promise<StudySessionMutationResult> {
    const result = await updateSession(sessionId, patch, {
      validCourseIds,
      validTaskIds,
    });
    if (result.ok) {
      setSessionToEdit(null);
      setSelectedDateOverride(result.session.date);
      setFeedback(`Updated "${result.session.title}".`);
    }
    return result;
  }

  async function handleComplete(sessionId: string) {
    const result = await completeSession(sessionId);
    if (result.ok) {
      setFeedback(`Marked "${result.session.title}" as completed.`);
    } else {
      setFeedback(result.error);
    }
  }

  async function handleCancel(sessionId: string) {
    const result = await cancelSession(sessionId);
    if (result.ok) {
      setFeedback(`Cancelled "${result.session.title}".`);
    } else {
      setFeedback(result.error);
    }
  }

  async function handleReopen(sessionId: string) {
    const result = await reopenSession(sessionId);
    if (result.ok) {
      setFeedback(`Moved "${result.session.title}" back to scheduled.`);
    } else {
      setFeedback(result.error);
    }
  }

  async function handleConfirmDelete() {
    if (!sessionToDelete) return;
    const title = sessionToDelete.title;
    const deletedId = sessionToDelete.id;
    const ok = await deleteSession(deletedId);
    if (!ok) {
      setSessionToDelete(null);
      return;
    }
    setSessionToDelete(null);
    if (sessionToViewId === deletedId) setSessionToViewId(null);
    setFeedback(`Deleted session "${title}".`);
  }

  const headerTitle = activeDate ? formatMonthYearLabel(activeDate) : "Calendar";
  const subLabel =
    view === "week" && weekDates.length > 0
      ? formatWeekRangeLabel(weekDates)
      : view === "day" && activeDate
        ? formatFullDateLabel(activeDate, preferences.dateFormat)
        : null;

  const navUnitLabel =
    view === "day" ? "day" : view === "week" ? "week" : "month";

  return (
    <>
      {/* Calendar Header & Controls */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-headline text-headline-lg text-on-surface">
              {headerTitle}
            </h1>
            <div className="inline-flex items-center rounded border border-border bg-surface overflow-hidden">
              <button
                type="button"
                onClick={() => handleNavigate(-1)}
                aria-label={`Previous ${navUnitLabel}`}
                className="p-1.5 text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
              >
                <ChevronLeft
                  className="w-4 h-4 stroke-[1.75]"
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={handleToday}
                className="px-3 py-1 text-label-md text-on-surface border-x border-border hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => handleNavigate(1)}
                aria-label={`Next ${navUnitLabel}`}
                className="p-1.5 text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
              >
                <ChevronRight
                  className="w-4 h-4 stroke-[1.75]"
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
          {subLabel && (
            <span className="text-body-sm text-text-secondary">{subLabel}</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="tablist"
            aria-label="Calendar view"
            className="inline-flex items-center p-1 rounded bg-surface-subtle border border-border gap-1"
          >
            {VIEW_TABS.map((tab) => {
              const active = view === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setView(tab.id)}
                  className={cn(
                    "px-3 py-1 rounded-sm text-label-md transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                    active
                      ? "bg-surface text-on-surface border border-border"
                      : "text-secondary hover:text-on-surface border border-transparent",
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <Button
            type="button"
            variant="default"
            onClick={() => openCreateDialog()}
          >
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Session</span>
          </Button>
        </div>
      </section>

      {storageError && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface border border-primary flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{storageError}</span>
          </div>
          <button
            type="button"
            onClick={clearStorageError}
            aria-label="Dismiss error"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-border flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <span>{feedback}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {sessionConflicts.length > 0 && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface-subtle border border-border-strong flex flex-col gap-1 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>
              {sessionConflicts.length}{" "}
              {sessionConflicts.length === 1
                ? "study session overlaps"
                : "study sessions overlap"}{" "}
              an active commitment
            </span>
          </div>
          <p className="text-text-secondary tabular-nums">
            {sessionConflicts
              .slice(0, 2)
              .map(
                (item) =>
                  `"${item.session.title}" (${formatShortDateBadge(item.session.date)} ${item.session.startTime}–${item.session.endTime}) overlaps "${item.commitment.title}"`,
              )
              .join(" · ")}
          </p>
        </div>
      )}

      {/* Main Calendar Grid + Summary Sidebar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9 bg-surface border border-border rounded-md overflow-hidden">
          {!activeDate ? (
            <div className="p-10 text-center text-body-sm text-text-secondary">
              Loading calendar...
            </div>
          ) : view === "week" ? (
            <CalendarWeekView
              weekDates={weekDates}
              selectedDate={activeDate}
              todayDate={todayDate}
              sessions={weekSessions}
              commitments={availabilityConfig.commitments}
              resolveCourseTitle={(id) => getCourse(id)?.title}
              onSelectDate={(date) => setSelectedDateOverride(date)}
              onSelectSession={(session) => setSessionToViewId(session.id)}
              onEmptySlotClick={(date, hour) => openCreateDialog(date, hour)}
            />
          ) : view === "day" ? (
            <CalendarDayView
              title={formatFullDateLabel(activeDate, preferences.dateFormat)}
              sessions={daySessions}
              commitmentSegments={dayCommitmentSegments}
              resolveCourseTitle={(id) => getCourse(id)?.title}
              resolveTaskTitle={(id) => getTask(id)?.title}
              onSelectSession={(session) => setSessionToViewId(session.id)}
              onCompleteSession={handleComplete}
              onEditSession={(session) => {
                setFeedback(null);
                setSessionToEdit(session);
              }}
              onDeleteSession={(session) => setSessionToDelete(session)}
              onAddSession={() => openCreateDialog(activeDate)}
            />
          ) : (
            <CalendarMonthView
              gridDates={monthGridDates}
              anchorDate={activeDate}
              selectedDate={activeDate}
              todayDate={todayDate}
              weekStartDay={preferences.weekStartDay}
              dateFormat={preferences.dateFormat}
              sessions={sessions}
              commitments={availabilityConfig.commitments}
              resolveCourseTitle={(id) => getCourse(id)?.title}
              onSelectDate={(date) => setSelectedDateOverride(date)}
              onSelectSession={(session) => setSessionToViewId(session.id)}
              onAddSessionForDate={(date) => openCreateDialog(date)}
            />
          )}
        </div>

        <CalendarSidebar summary={weekSummary} />
      </section>

      {createDefaults && (
        <SessionDialog
          mode="create"
          defaultDate={createDefaults.date}
          defaultStartTime={createDefaults.startTime}
          defaultEndTime={createDefaults.endTime}
          courses={courses}
          tasks={tasks}
          onCreate={handleCreate}
          onClose={() => setCreateDefaults(null)}
        />
      )}

      {sessionToEdit && (
        <SessionDialog
          mode="edit"
          session={sessionToEdit}
          courses={courses}
          tasks={tasks}
          onUpdate={handleUpdate}
          onClose={() => setSessionToEdit(null)}
        />
      )}

      {sessionToView && !sessionToEdit && !sessionToDelete && (
        <SessionDetailDialog
          session={sessionToView}
          courseTitle={
            sessionToView.courseId
              ? getCourse(sessionToView.courseId)?.title
              : undefined
          }
          taskTitle={
            sessionToView.taskId
              ? getTask(sessionToView.taskId)?.title
              : undefined
          }
          onComplete={handleComplete}
          onCancelSession={handleCancel}
          onReopen={handleReopen}
          onEdit={(item) => {
            setSessionToViewId(null);
            setFeedback(null);
            setSessionToEdit(item);
          }}
          onDelete={(item) => setSessionToDelete(item)}
          onClose={() => setSessionToViewId(null)}
        />
      )}

      <ConfirmDialog
        open={sessionToDelete !== null}
        title="Delete study session?"
        description={
          sessionToDelete
            ? `This will permanently remove "${sessionToDelete.title}" (${sessionToDelete.date}, ${sessionToDelete.startTime} – ${sessionToDelete.endTime}) from your calendar.`
            : ""
        }
        confirmLabel="Delete Session"
        onConfirm={handleConfirmDelete}
        onCancel={() => setSessionToDelete(null)}
      />
    </>
  );
}
