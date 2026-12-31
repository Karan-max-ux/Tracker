"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Edit2,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { useAvailability } from "@/hooks/use-availability";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import {
  WEEKDAY_LABELS,
  createWindowId,
  findSessionCommitmentConflicts,
  formatCommitmentScheduleLabel,
} from "@/lib/availability-service";
import {
  formatShortDateBadge,
  isOvernightTimeRange,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import type {
  CommitmentInput,
  CommitmentMutationResult,
  CommitmentRecord,
  DayAvailability,
  WeekdayKey,
} from "@/types/availability";
import { CommitmentDialog } from "./commitment-dialog";

function suggestNextWindow(day: DayAvailability): {
  startTime: string;
  endTime: string;
} {
  if (day.windows.length === 0) {
    return { startTime: "09:00", endTime: "11:00" };
  }
  const sorted = [...day.windows].sort((a, b) =>
    a.endTime.localeCompare(b.endTime),
  );
  const lastEnd = sorted[sorted.length - 1].endTime;
  const [hhStr, mmStr] = lastEnd.split(":");
  const startTotal = Math.min(Number(hhStr) * 60 + Number(mmStr) + 60, 22 * 60);
  const endTotal = Math.min(startTotal + 120, 23 * 60 + 59);
  const fmt = (m: number) =>
    `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  return { startTime: fmt(startTotal), endTime: fmt(endTotal) };
}

export function AvailabilityView() {
  const {
    config,
    storageError,
    clearStorageError,
    saveWeeklyAvailability,
    addCommitment,
    updateCommitment,
    toggleCommitmentEnabled,
    deleteCommitment,
    resetAvailability,
  } = useAvailability();
  const { preferences } = usePreferences();
  const { sessions } = useStudySessions();

  const [draftWeeklyOverride, setDraftWeeklyOverride] = useState<
    DayAvailability[] | null
  >(null);
  const [dayErrors, setDayErrors] = useState<
    Partial<Record<WeekdayKey, string>>
  >({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [isCreateCommitmentOpen, setIsCreateCommitmentOpen] = useState(false);
  const [commitmentToEdit, setCommitmentToEdit] =
    useState<CommitmentRecord | null>(null);
  const [commitmentToDelete, setCommitmentToDelete] =
    useState<CommitmentRecord | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const weekly = draftWeeklyOverride ?? config.weekly;
  const hasUnsavedChanges = draftWeeklyOverride !== null;
  const hasAnyAvailabilityConfigured = weekly.some(
    (entry) => entry.enabled && entry.windows.length > 0,
  );

  const sessionConflicts = useMemo(
    () => findSessionCommitmentConflicts(sessions, config.commitments),
    [sessions, config.commitments],
  );

  function updateDraftWeekly(updater: (prev: DayAvailability[]) => DayAvailability[]) {
    setDraftWeeklyOverride((prev) => updater(prev ?? config.weekly));
    setFeedback(null);
    setErrorBanner(null);
  }

  function toggleDay(dayKey: WeekdayKey) {
    updateDraftWeekly((prev) =>
      prev.map((item) =>
        item.day === dayKey
          ? {
              ...item,
              enabled: !item.enabled,
              windows:
                !item.enabled && item.windows.length === 0
                  ? [
                      {
                        id: createWindowId(),
                        startTime: "09:00",
                        endTime: "12:00",
                      },
                    ]
                  : item.windows,
            }
          : item,
      ),
    );
    setDayErrors((prev) => ({ ...prev, [dayKey]: undefined }));
  }

  function updateWindowTime(
    dayKey: WeekdayKey,
    windowId: string,
    field: "startTime" | "endTime",
    value: string,
  ) {
    updateDraftWeekly((prev) =>
      prev.map((item) =>
        item.day === dayKey
          ? {
              ...item,
              windows: item.windows.map((win) =>
                win.id === windowId ? { ...win, [field]: value } : win,
              ),
            }
          : item,
      ),
    );
    setDayErrors((prev) => ({ ...prev, [dayKey]: undefined }));
  }

  function addWindow(dayKey: WeekdayKey) {
    updateDraftWeekly((prev) =>
      prev.map((item) => {
        if (item.day !== dayKey) return item;
        const suggested = suggestNextWindow(item);
        return {
          ...item,
          enabled: true,
          windows: [
            ...item.windows,
            { id: createWindowId(), ...suggested },
          ],
        };
      }),
    );
    setDayErrors((prev) => ({ ...prev, [dayKey]: undefined }));
  }

  function removeWindow(dayKey: WeekdayKey, windowId: string) {
    updateDraftWeekly((prev) =>
      prev.map((item) =>
        item.day === dayKey
          ? {
              ...item,
              windows: item.windows.filter((win) => win.id !== windowId),
            }
          : item,
      ),
    );
    setDayErrors((prev) => ({ ...prev, [dayKey]: undefined }));
  }

  async function handleSaveAvailability() {
    const result = await saveWeeklyAvailability(weekly);
    if (!result.ok) {
      setDayErrors(result.dayErrors);
      setErrorBanner(result.error);
      setFeedback(null);
      return;
    }

    setDayErrors({});
    setErrorBanner(null);
    setDraftWeeklyOverride(null);
    setFeedback("Weekly study availability saved.");
  }

  async function handleCreateCommitment(
    input: CommitmentInput,
  ): Promise<CommitmentMutationResult> {
    const result = await addCommitment(input);
    if (result.ok) {
      setIsCreateCommitmentOpen(false);
      setFeedback(`Added commitment "${result.commitment.title}".`);
    }
    return result;
  }

  async function handleUpdateCommitment(
    input: CommitmentInput,
  ): Promise<CommitmentMutationResult> {
    if (!commitmentToEdit) {
      return { ok: false, error: "Commitment not found.", fieldErrors: {} };
    }
    const result = await updateCommitment(commitmentToEdit.id, input);
    if (result.ok) {
      setCommitmentToEdit(null);
      setFeedback(`Updated commitment "${result.commitment.title}".`);
    }
    return result;
  }

  async function handleToggleCommitment(id: string) {
    const result = await toggleCommitmentEnabled(id);
    if (!result.ok) {
      setErrorBanner(result.error);
      setFeedback(null);
    } else {
      setErrorBanner(null);
      setFeedback(
        `${result.commitment.enabled ? "Enabled" : "Disabled"} "${result.commitment.title}".`,
      );
    }
  }

  async function handleConfirmDeleteCommitment() {
    if (!commitmentToDelete) return;
    const title = commitmentToDelete.title;
    const ok = await deleteCommitment(commitmentToDelete.id);
    setCommitmentToDelete(null);
    if (!ok) return;
    setFeedback(`Deleted commitment "${title}".`);
  }

  async function handleConfirmReset() {
    const ok = await resetAvailability();
    setIsResetConfirmOpen(false);
    if (!ok) return;
    setDraftWeeklyOverride(null);
    setDayErrors({});
    setErrorBanner(null);
    setFeedback("Availability and commitments reset to defaults.");
  }

  return (
    <div className="max-w-[1000px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Study Availability"
        description="Configure your weekly available windows and personal commitments."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsResetConfirmOpen(true)}
            >
              <RotateCcw className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>Reset Defaults</span>
            </Button>
            <Button
              type="button"
              variant="default"
              onClick={handleSaveAvailability}
            >
              Save Availability
            </Button>
          </div>
        }
      />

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
            aria-label="Dismiss storage error"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {errorBanner && (
        <div
          role="alert"
          className="p-3.5 rounded bg-surface border border-primary flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{errorBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            aria-label="Dismiss validation error"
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
          <div className="flex items-center gap-2">
            <CheckCircle2
              className="w-4 h-4 text-on-surface stroke-[1.75] shrink-0"
              aria-hidden="true"
            />
            <span>{feedback}</span>
          </div>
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
          className="p-4 rounded bg-surface-subtle border border-border-strong flex flex-col gap-1.5 text-body-sm text-on-surface"
        >
          <div className="flex items-center gap-2 font-medium">
            <AlertTriangle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>
              {sessionConflicts.length}{" "}
              {sessionConflicts.length === 1
                ? "existing study session overlaps"
                : "existing study sessions overlap"}{" "}
              your commitments
            </span>
          </div>
          <p className="text-text-secondary">
            Existing study sessions are never moved or deleted automatically.
            Review them on{" "}
            <Link href="/calendar" className="text-on-surface underline">
              Calendar
            </Link>
            :
          </p>
          <ul className="list-disc pl-5 text-text-secondary tabular-nums">
            {sessionConflicts.slice(0, 3).map((item, idx) => (
              <li key={`${item.session.id}-${item.commitment.id}-${idx}`}>
                &ldquo;{item.session.title}&rdquo; (
                {formatShortDateBadge(item.session.date)}{" "}
                {item.session.startTime}–{item.session.endTime}) overlaps &ldquo;
                {item.commitment.title}&rdquo; ({item.segment.startTime}–
                {item.segment.endTime})
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Weekly Study Windows */}
      <Card className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle>Weekly Study Windows</CardTitle>
            <p className="text-body-sm text-text-secondary">
              Add one or more non-overlapping available study windows for each
              day of the week.
            </p>
          </div>
          {hasUnsavedChanges && (
            <Badge variant="outline" className="text-on-surface">
              Unsaved changes
            </Badge>
          )}
        </div>

        {!hasAnyAvailabilityConfigured && (
          <div className="p-4 rounded border border-border bg-surface-subtle text-body-sm text-text-secondary">
            No weekly study availability configured yet. Enable any day below
            and add one or more time windows to define when you are available to
            study.
          </div>
        )}

        <div className="divide-y divide-border">
          {weekly.map((dayEntry) => {
            const error = dayErrors[dayEntry.day];
            const label = WEEKDAY_LABELS[dayEntry.day];

            return (
              <div
                key={dayEntry.day}
                className="py-3.5 flex flex-col gap-2"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-3">
                  <label className="flex items-center gap-3 w-36 pt-1.5 cursor-pointer shrink-0">
                    <Checkbox
                      checked={dayEntry.enabled}
                      onCheckedChange={() => toggleDay(dayEntry.day)}
                      aria-label={`Available on ${label}`}
                    />
                    <span
                      className={cn(
                        "text-label-md",
                        dayEntry.enabled
                          ? "text-on-surface"
                          : "text-text-secondary",
                      )}
                    >
                      {label}
                    </span>
                  </label>

                  {dayEntry.enabled ? (
                    <div className="flex-1 flex flex-col gap-2">
                      {dayEntry.windows.map((win, index) => (
                        <div
                          key={win.id}
                          className="flex flex-wrap items-center gap-2"
                        >
                          <Input
                            type="time"
                            value={win.startTime}
                            onChange={(event) =>
                              updateWindowTime(
                                dayEntry.day,
                                win.id,
                                "startTime",
                                event.target.value,
                              )
                            }
                            aria-label={`${label} window ${index + 1} start time`}
                            className="w-auto px-2.5 py-1.5 bg-surface tabular-nums"
                          />
                          <span className="text-text-secondary text-body-sm">
                            to
                          </span>
                          <Input
                            type="time"
                            value={win.endTime}
                            onChange={(event) =>
                              updateWindowTime(
                                dayEntry.day,
                                win.id,
                                "endTime",
                                event.target.value,
                              )
                            }
                            aria-label={`${label} window ${index + 1} end time`}
                            className="w-auto px-2.5 py-1.5 bg-surface tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => removeWindow(dayEntry.day, win.id)}
                            aria-label={`Remove ${label} window ${index + 1}`}
                            title="Remove window"
                            className="p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                          >
                            <Trash2
                              className="w-3.5 h-3.5 stroke-[1.75]"
                              aria-hidden="true"
                            />
                          </button>
                        </div>
                      ))}

                      <div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => addWindow(dayEntry.day)}
                          className="px-2"
                        >
                          <Plus
                            className="w-3.5 h-3.5 stroke-[1.75]"
                            aria-hidden="true"
                          />
                          <span>Add Window</span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <span className="text-body-sm text-text-secondary pt-1.5 flex-1">
                      Unavailable
                    </span>
                  )}
                </div>

                {error && (
                  <p
                    role="alert"
                    className="inline-flex items-center gap-1.5 text-label-sm text-on-surface md:pl-[156px]"
                  >
                    <AlertCircle
                      className="w-3.5 h-3.5 shrink-0 stroke-[1.75]"
                      aria-hidden="true"
                    />
                    <span>{error}</span>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Personal Commitments */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>Personal Commitments</CardTitle>
            <p className="text-body-sm text-text-secondary">
              Add recurring or one-time blocked periods. Commitments appear on
              your calendar as unavailable time and are not counted as study
              hours.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setFeedback(null);
              setErrorBanner(null);
              setIsCreateCommitmentOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Add Commitment</span>
          </Button>
        </div>

        {config.commitments.length > 0 ? (
          <div className="divide-y divide-border border border-border rounded overflow-hidden">
            {config.commitments.map((commitment) => (
              <div
                key={commitment.id}
                className={cn(
                  "p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                  !commitment.enabled && "bg-surface-subtle/50",
                )}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Checkbox
                    checked={commitment.enabled}
                    onCheckedChange={() =>
                      handleToggleCommitment(commitment.id)
                    }
                    className="mt-0.5"
                    aria-label={`${commitment.enabled ? "Disable" : "Enable"} ${commitment.title}`}
                  />
                  <div className="flex flex-col gap-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="subtle">{commitment.category}</Badge>
                      <span
                        className={cn(
                          "text-label-md truncate",
                          commitment.enabled
                            ? "text-on-surface"
                            : "text-text-secondary line-through",
                        )}
                      >
                        {commitment.title}
                      </span>
                      <Badge variant="outline">
                        {commitment.recurrence === "recurring"
                          ? "Recurring"
                          : "One-time"}
                      </Badge>
                      {isOvernightTimeRange(
                        commitment.startTime,
                        commitment.endTime,
                      ) && <Badge variant="outline">Overnight</Badge>}
                      {!commitment.enabled && (
                        <span className="text-label-sm text-text-muted">
                          Disabled
                        </span>
                      )}
                    </div>
                    <span className="text-body-sm text-text-secondary tabular-nums">
                      {formatCommitmentScheduleLabel(commitment)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0 pl-7 sm:pl-0">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setErrorBanner(null);
                      setCommitmentToEdit(commitment);
                    }}
                    aria-label={`Edit ${commitment.title}`}
                    title="Edit commitment"
                    className="p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <Edit2
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommitmentToDelete(commitment)}
                    aria-label={`Delete ${commitment.title}`}
                    title="Delete commitment"
                    className="p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
                  >
                    <Trash2
                      className="w-3.5 h-3.5 stroke-[1.75]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 rounded border border-border bg-surface-subtle text-center flex flex-col items-center gap-2">
            <p className="text-label-md text-on-surface">
              No commitments added yet
            </p>
            <p className="text-body-sm text-text-secondary max-w-md">
              Add your own college classes, work shifts, meals, exercise, or
              one-time events to mark unavailable periods.
            </p>
          </div>
        )}
      </Card>

      {/* Study Preferences Summary */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col gap-1">
            <CardTitle>Study Preferences</CardTitle>
            <p className="text-body-sm text-text-secondary">
              Manage daily goals, session durations, breaks, and scheduling
              behaviour in Preferences.
            </p>
          </div>
          <Link
            href="/settings/preferences"
            className="text-label-md text-on-surface hover:underline inline-flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
          >
            <span>Edit Preferences</span>
            <ArrowRight className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-body-sm">
          <div className="p-3 rounded bg-surface-subtle border border-border flex flex-col gap-0.5">
            <span className="text-text-secondary">Daily target</span>
            <span className="text-on-surface font-medium tabular-nums">
              {preferences.dailyTargetMinutes} min
            </span>
          </div>
          <div className="p-3 rounded bg-surface-subtle border border-border flex flex-col gap-0.5">
            <span className="text-text-secondary">Preferred session</span>
            <span className="text-on-surface font-medium tabular-nums">
              {preferences.preferredSessionMinutes} min
            </span>
          </div>
          <div className="p-3 rounded bg-surface-subtle border border-border flex flex-col gap-0.5">
            <span className="text-text-secondary">Short break</span>
            <span className="text-on-surface font-medium tabular-nums">
              {preferences.shortBreakMinutes} min
            </span>
          </div>
          <div className="p-3 rounded bg-surface-subtle border border-border flex flex-col gap-0.5">
            <span className="text-text-secondary">Study window</span>
            <span className="text-on-surface font-medium tabular-nums">
              {preferences.preferredStartTime} – {preferences.preferredEndTime}
            </span>
          </div>
        </div>
      </Card>

      {isCreateCommitmentOpen && (
        <CommitmentDialog
          mode="create"
          onSave={handleCreateCommitment}
          onClose={() => setIsCreateCommitmentOpen(false)}
        />
      )}

      {commitmentToEdit && (
        <CommitmentDialog
          mode="edit"
          commitment={commitmentToEdit}
          onSave={handleUpdateCommitment}
          onClose={() => setCommitmentToEdit(null)}
        />
      )}

      <ConfirmDialog
        open={commitmentToDelete !== null}
        title="Delete commitment?"
        description={
          commitmentToDelete
            ? `This will permanently remove "${commitmentToDelete.title}" from your availability settings. Existing study sessions will not be affected.`
            : ""
        }
        confirmLabel="Delete Commitment"
        onConfirm={handleConfirmDeleteCommitment}
        onCancel={() => setCommitmentToDelete(null)}
      />

      <ConfirmDialog
        open={isResetConfirmOpen}
        title="Reset availability to defaults?"
        description="This will disable all weekly study days, clear all availability windows, and remove custom commitments. Your courses, tasks, and study sessions will not be affected."
        confirmLabel="Reset Availability"
        onConfirm={handleConfirmReset}
        onCancel={() => setIsResetConfirmOpen(false)}
      />
    </div>
  );
}
