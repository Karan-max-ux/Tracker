"use client";

import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  COMMITMENT_CATEGORIES,
  WEEKDAY_ORDER,
  WEEKDAY_SHORT_LABELS,
} from "@/lib/availability-service";
import {
  formatCompactDuration,
  getIntervalDurationMinutes,
  getLocalDateString,
  isOvernightTimeRange,
} from "@/lib/date";
import { cn } from "@/lib/utils";
import type {
  CommitmentCategory,
  CommitmentFieldErrors,
  CommitmentInput,
  CommitmentMutationResult,
  CommitmentRecurrence,
  CommitmentRecord,
  WeekdayKey,
} from "@/types/availability";

interface CommitmentDialogProps {
  mode: "create" | "edit";
  commitment?: CommitmentRecord;
  onSave: (input: CommitmentInput) => CommitmentMutationResult;
  onClose: () => void;
}

export function CommitmentDialog({
  mode,
  commitment,
  onSave,
  onClose,
}: CommitmentDialogProps) {
  const [title, setTitle] = useState(commitment?.title ?? "");
  const [category, setCategory] = useState<CommitmentCategory>(
    commitment?.category ?? "College",
  );
  const [description, setDescription] = useState(commitment?.description ?? "");
  const [enabled, setEnabled] = useState(commitment?.enabled ?? true);
  const [recurrence, setRecurrence] = useState<CommitmentRecurrence>(
    commitment?.recurrence ?? "recurring",
  );
  const [weekdays, setWeekdays] = useState<WeekdayKey[]>(
    commitment?.weekdays?.length
      ? commitment.weekdays
      : ["mon", "tue", "wed", "thu", "fri"],
  );
  const [startTime, setStartTime] = useState(commitment?.startTime ?? "12:00");
  const [endTime, setEndTime] = useState(commitment?.endTime ?? "14:00");
  const [startDate, setStartDate] = useState(commitment?.startDate ?? "");
  const [endDate, setEndDate] = useState(commitment?.endDate ?? "");
  const [specificDate, setSpecificDate] = useState(
    () => commitment?.specificDate ?? getLocalDateString(),
  );
  const [errors, setErrors] = useState<CommitmentFieldErrors>({});

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function clearError(field: keyof CommitmentFieldErrors) {
    setErrors((prev) => {
      if (!prev[field] && !prev.conflict) return prev;
      return { ...prev, [field]: undefined, conflict: undefined };
    });
  }

  function toggleWeekday(day: WeekdayKey) {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((item) => item !== day) : [...prev, day],
    );
    clearError("weekdays");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const result = onSave({
      title,
      category,
      description: description.trim() || undefined,
      enabled,
      recurrence,
      weekdays: recurrence === "recurring" ? weekdays : [],
      startTime,
      endTime,
      startDate:
        recurrence === "recurring" ? startDate.trim() || undefined : undefined,
      endDate:
        recurrence === "recurring" ? endDate.trim() || undefined : undefined,
      specificDate: recurrence === "one-time" ? specificDate : undefined,
    });

    if (!result.ok) {
      setErrors(result.fieldErrors);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="commitment-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div className="relative z-10 w-full max-w-lg max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="commitment-dialog-title"
              className="font-title text-title-md text-on-surface"
            >
              {mode === "edit" ? "Edit Commitment" : "Add Commitment"}
            </h3>
            <p className="text-body-sm text-text-secondary">
              Block recurring or one-time periods when you cannot study.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close commitment dialog"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        {errors.conflict && (
          <div
            role="alert"
            className="p-3 rounded bg-surface-subtle border border-primary flex items-start gap-2 text-body-sm text-on-surface"
          >
            <AlertCircle
              className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{errors.conflict}</span>
          </div>
        )}

        <form
          noValidate
          onSubmit={handleSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Title <span aria-hidden="true">*</span>
            </span>
            <Input
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              placeholder="e.g. College Lectures, Shift, Gym"
              aria-invalid={Boolean(errors.title)}
              className="bg-surface py-2 text-body-md"
            />
            {errors.title && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.title}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Category</span>
            <Select
              value={category}
              onChange={(event) =>
                setCategory(event.target.value as CommitmentCategory)
              }
              className="w-full"
            >
              {COMMITMENT_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Recurrence</span>
            <Select
              value={recurrence}
              onChange={(event) => {
                setRecurrence(event.target.value as CommitmentRecurrence);
                clearError("weekdays");
                clearError("specificDate");
              }}
              className="w-full"
            >
              <option value="recurring">Recurring weekly</option>
              <option value="one-time">One-time</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Start time <span aria-hidden="true">*</span>
            </span>
            <Input
              type="time"
              value={startTime}
              onChange={(event) => {
                setStartTime(event.target.value);
                clearError("startTime");
                clearError("endTime");
              }}
              aria-invalid={Boolean(errors.startTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.startTime && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.startTime}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              End time <span aria-hidden="true">*</span>
            </span>
            <Input
              type="time"
              value={endTime}
              onChange={(event) => {
                setEndTime(event.target.value);
                clearError("endTime");
              }}
              aria-invalid={Boolean(errors.endTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {errors.endTime && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.endTime}
              </span>
            )}
          </label>

          {!errors.startTime &&
            !errors.endTime &&
            isOvernightTimeRange(startTime, endTime) && (
              <p className="sm:col-span-2 text-body-sm text-text-secondary bg-surface-subtle border border-border rounded px-3 py-2 tabular-nums">
                Overnight commitment — spans from {startTime} to midnight, then
                continues 00:00 – {endTime} the next day (
                {formatCompactDuration(
                  getIntervalDurationMinutes(startTime, endTime),
                )}{" "}
                total).
              </p>
            )}

          {recurrence === "recurring" ? (
            <>
              <div className="sm:col-span-2 flex flex-col gap-2">
                <span className="text-label-md text-on-surface">
                  Weekdays <span aria-hidden="true">*</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAY_ORDER.map((day) => {
                    const selected = weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleWeekday(day)}
                        className={cn(
                          "px-3 py-1.5 rounded border text-label-sm transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer",
                          selected
                            ? "bg-primary border-primary text-on-primary"
                            : "bg-surface border-border text-on-surface hover:bg-surface-subtle",
                        )}
                      >
                        {WEEKDAY_SHORT_LABELS[day]}
                      </button>
                    );
                  })}
                </div>
                {errors.weekdays && (
                  <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.weekdays}
                  </span>
                )}
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">
                  Start date (optional)
                </span>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(event) => {
                    setStartDate(event.target.value);
                    clearError("startDate");
                    clearError("endDate");
                  }}
                  aria-invalid={Boolean(errors.startDate)}
                  className="bg-surface py-2 text-body-md tabular-nums"
                />
                {errors.startDate && (
                  <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.startDate}
                  </span>
                )}
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="text-label-md text-on-surface">
                  End date (optional)
                </span>
                <Input
                  type="date"
                  value={endDate}
                  onChange={(event) => {
                    setEndDate(event.target.value);
                    clearError("endDate");
                  }}
                  aria-invalid={Boolean(errors.endDate)}
                  className="bg-surface py-2 text-body-md tabular-nums"
                />
                {errors.endDate && (
                  <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {errors.endDate}
                  </span>
                )}
              </label>
            </>
          ) : (
            <label className="sm:col-span-2 flex flex-col gap-1.5">
              <span className="text-label-md text-on-surface">
                Date <span aria-hidden="true">*</span>
              </span>
              <Input
                type="date"
                value={specificDate}
                onChange={(event) => {
                  setSpecificDate(event.target.value);
                  clearError("specificDate");
                }}
                aria-invalid={Boolean(errors.specificDate)}
                className="bg-surface py-2 text-body-md tabular-nums"
              />
              {errors.specificDate && (
                <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {errors.specificDate}
                </span>
              )}
            </label>
          )}

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Description (optional)
            </span>
            <Textarea
              rows={2}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Additional notes about this commitment..."
            />
          </label>

          <label className="sm:col-span-2 flex items-center gap-2.5 cursor-pointer">
            <Checkbox
              checked={enabled}
              onCheckedChange={(next) => {
                setEnabled(next);
                clearError("conflict");
              }}
            />
            <span className="text-label-md text-on-surface">
              Active (show on calendar and warn about conflicts)
            </span>
          </label>

          <div className="sm:col-span-2 flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              {mode === "edit" ? "Save Commitment" : "Add Commitment"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
