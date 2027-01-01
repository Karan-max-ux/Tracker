"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, RotateCcw, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { NOTIFICATION_SETTINGS } from "@/data/mock/settings";
import { DeleteAccountCard } from "./delete-account-card";
import { GoogleAccountCard } from "./google-account-card";
import { usePreferences } from "@/hooks/use-preferences";
import {
  WEEKDAY_ORDER,
  WEEKDAY_SHORT_LABELS,
} from "@/lib/availability-service";
import { formatHoursFromMinutes } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { WeekdayKey } from "@/types/availability";
import type {
  DateFormatPreference,
  DefaultCoursePriority,
  FocusPreference,
  InterfaceDensity,
  NotificationPreferenceId,
  PreferencesConfig,
  PreferencesFieldErrors,
  SchedulingStrategy,
  StudyTimePreference,
  WeekStartDay,
} from "@/types/preferences";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{message}</span>
    </span>
  );
}

interface PreferencesViewProps {
  googleAuthEnabled?: boolean;
  googleConnectedParam?: boolean;
  oauthErrorCode?: string | null;
}

export function PreferencesView({
  googleAuthEnabled = false,
  googleConnectedParam = false,
  oauthErrorCode = null,
}: PreferencesViewProps = {}) {
  const {
    preferences,
    storageError,
    clearStorageError,
    savePreferences,
    resetPreferences,
  } = usePreferences();

  const [draftOverride, setDraftOverride] = useState<PreferencesConfig | null>(
    null,
  );
  const [errors, setErrors] = useState<PreferencesFieldErrors>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [isResetConfirmOpen, setIsResetConfirmOpen] = useState(false);

  const draft = draftOverride ?? preferences;
  const hasUnsavedChanges = draftOverride !== null;

  function patchDraft<K extends keyof PreferencesConfig>(
    key: K,
    value: PreferencesConfig[K],
    errorKey?: keyof PreferencesFieldErrors,
  ) {
    setDraftOverride((prev) => ({
      ...(prev ?? preferences),
      [key]: value,
    }));
    if (errorKey) {
      setErrors((prev) => ({ ...prev, [errorKey]: undefined }));
    }
    setFeedback(null);
    setErrorBanner(null);
  }

  function toggleStudyDay(day: WeekdayKey) {
    const current = draft.preferredStudyDays;
    const next = current.includes(day)
      ? current.filter((item) => item !== day)
      : [...current, day];
    patchDraft("preferredStudyDays", next, "preferredStudyDays");
  }

  function toggleNotification(id: NotificationPreferenceId, checked: boolean) {
    setDraftOverride((prev) => {
      const base = prev ?? preferences;
      return {
        ...base,
        notifications: {
          ...base.notifications,
          [id]: checked,
        },
      };
    });
    setFeedback(null);
    setErrorBanner(null);
  }

  async function handleSave() {
    const result = await savePreferences(draft);
    if (!result.ok) {
      setErrors(result.fieldErrors);
      setErrorBanner(result.error);
      setFeedback(null);
      return;
    }

    setErrors({});
    setErrorBanner(null);
    setDraftOverride(null);
    setFeedback("Preferences saved.");
  }

  async function handleConfirmReset() {
    const ok = await resetPreferences();
    setIsResetConfirmOpen(false);
    if (!ok) return;
    setDraftOverride(null);
    setErrors({});
    setErrorBanner(null);
    setFeedback("Preferences reset to defaults.");
  }

  function parseNumericInput(value: string): number {
    if (value.trim() === "") return NaN;
    return Number(value);
  }

  return (
    <div className="max-w-[900px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Preferences"
        description="Customize your workspace defaults, study targets, session durations, and notifications."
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
            <Button type="button" variant="default" onClick={handleSave}>
              Save Preferences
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

      {hasUnsavedChanges && (
        <div className="flex justify-end">
          <Badge variant="outline" className="text-on-surface">
            Unsaved changes
          </Badge>
        </div>
      )}

      {/* General */}
      <Card className="p-6">
        <CardTitle>General</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Display name</span>
            <Input
              type="text"
              value={draft.displayName}
              onChange={(event) =>
                patchDraft("displayName", event.target.value, "displayName")
              }
              aria-invalid={Boolean(errors.displayName)}
              className="bg-surface py-2 text-body-md"
            />
            <FieldError message={errors.displayName} />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Time zone</span>
            <Select
              value={draft.timeZone}
              onChange={(event) => patchDraft("timeZone", event.target.value)}
              className="w-full"
            >
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="America/Los_Angeles">
                America/Los_Angeles (PST/PDT)
              </option>
              <option value="America/New_York">
                America/New_York (EST/EDT)
              </option>
              <option value="Europe/London">Europe/London (GMT/BST)</option>
              <option value="UTC">UTC</option>
            </Select>
            <span className="text-label-sm text-text-secondary">
              Currently affects only the assistant&apos;s context.
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Date format</span>
            <Select
              value={draft.dateFormat}
              onChange={(event) =>
                patchDraft(
                  "dateFormat",
                  event.target.value as DateFormatPreference,
                )
              }
              className="w-full"
            >
              <option value="mmm">MMM DD, YYYY (Dec 30, 2026)</option>
              <option value="iso">YYYY-MM-DD</option>
              <option value="dmy">DD/MM/YYYY</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Week starting day
            </span>
            <Select
              value={draft.weekStartDay}
              onChange={(event) =>
                patchDraft("weekStartDay", event.target.value as WeekStartDay)
              }
              className="w-full"
            >
              <option value="mon">Monday</option>
              <option value="sun">Sunday</option>
            </Select>
          </label>
        </div>
      </Card>

      {/* Study Goals */}
      <Card className="p-6">
        <CardTitle>Study Goals</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Daily study target (minutes)
            </span>
            <Input
              type="number"
              min={15}
              max={960}
              value={
                Number.isNaN(draft.dailyTargetMinutes)
                  ? ""
                  : draft.dailyTargetMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "dailyTargetMinutes",
                  parseNumericInput(event.target.value),
                  "dailyTargetMinutes",
                )
              }
              aria-invalid={Boolean(errors.dailyTargetMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {!Number.isNaN(draft.dailyTargetMinutes) &&
              draft.dailyTargetMinutes > 0 && (
                <span className="text-label-sm text-text-secondary tabular-nums">
                  ≈ {formatHoursFromMinutes(draft.dailyTargetMinutes)} per day
                </span>
              )}
            <FieldError message={errors.dailyTargetMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Weekly study target (minutes)
            </span>
            <Input
              type="number"
              min={15}
              max={6720}
              value={
                Number.isNaN(draft.weeklyTargetMinutes)
                  ? ""
                  : draft.weeklyTargetMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "weeklyTargetMinutes",
                  parseNumericInput(event.target.value),
                  "weeklyTargetMinutes",
                )
              }
              aria-invalid={Boolean(errors.weeklyTargetMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {!Number.isNaN(draft.weeklyTargetMinutes) &&
              draft.weeklyTargetMinutes > 0 && (
                <span className="text-label-sm text-text-secondary tabular-nums">
                  ≈ {formatHoursFromMinutes(draft.weeklyTargetMinutes)} per week
                </span>
              )}
            <FieldError message={errors.weeklyTargetMinutes} />
          </label>

          <div className="sm:col-span-2 flex flex-col gap-2">
            <span className="text-label-md text-on-surface">
              Preferred study days
            </span>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_ORDER.map((day) => {
                const selected = draft.preferredStudyDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleStudyDay(day)}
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
            <FieldError message={errors.preferredStudyDays} />
          </div>
        </div>
      </Card>

      {/* Study Session & Break Preferences */}
      <Card className="p-6">
        <CardTitle>Study Session &amp; Break Preferences</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Min session (min)
            </span>
            <Input
              type="number"
              min={5}
              max={240}
              value={
                Number.isNaN(draft.minSessionMinutes)
                  ? ""
                  : draft.minSessionMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "minSessionMinutes",
                  parseNumericInput(event.target.value),
                  "minSessionMinutes",
                )
              }
              aria-invalid={Boolean(errors.minSessionMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.minSessionMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred session (min)
            </span>
            <Input
              type="number"
              min={5}
              max={360}
              value={
                Number.isNaN(draft.preferredSessionMinutes)
                  ? ""
                  : draft.preferredSessionMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "preferredSessionMinutes",
                  parseNumericInput(event.target.value),
                  "preferredSessionMinutes",
                )
              }
              aria-invalid={Boolean(errors.preferredSessionMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.preferredSessionMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Max session (min)
            </span>
            <Input
              type="number"
              min={5}
              max={480}
              value={
                Number.isNaN(draft.maxSessionMinutes)
                  ? ""
                  : draft.maxSessionMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "maxSessionMinutes",
                  parseNumericInput(event.target.value),
                  "maxSessionMinutes",
                )
              }
              aria-invalid={Boolean(errors.maxSessionMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.maxSessionMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Short break (min)
            </span>
            <Input
              type="number"
              min={0}
              max={120}
              value={
                Number.isNaN(draft.shortBreakMinutes)
                  ? ""
                  : draft.shortBreakMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "shortBreakMinutes",
                  parseNumericInput(event.target.value),
                  "shortBreakMinutes",
                )
              }
              aria-invalid={Boolean(errors.shortBreakMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.shortBreakMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Long break (min)
            </span>
            <Input
              type="number"
              min={0}
              max={180}
              value={
                Number.isNaN(draft.longBreakMinutes)
                  ? ""
                  : draft.longBreakMinutes
              }
              onChange={(event) =>
                patchDraft(
                  "longBreakMinutes",
                  parseNumericInput(event.target.value),
                  "longBreakMinutes",
                )
              }
              aria-invalid={Boolean(errors.longBreakMinutes)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.longBreakMinutes} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Long-break frequency
            </span>
            <Input
              type="number"
              min={1}
              max={12}
              value={
                Number.isNaN(draft.longBreakFrequency)
                  ? ""
                  : draft.longBreakFrequency
              }
              onChange={(event) =>
                patchDraft(
                  "longBreakFrequency",
                  parseNumericInput(event.target.value),
                  "longBreakFrequency",
                )
              }
              aria-invalid={Boolean(errors.longBreakFrequency)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <span className="text-label-sm text-text-secondary">
              Sessions before a long break
            </span>
            <FieldError message={errors.longBreakFrequency} />
          </label>
        </div>
      </Card>

      {/* Preferred Study Time & Behaviour */}
      <Card className="p-6">
        <CardTitle>Preferred Study Time &amp; Behaviour</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred start time
            </span>
            <Input
              type="time"
              value={draft.preferredStartTime}
              onChange={(event) =>
                patchDraft(
                  "preferredStartTime",
                  event.target.value,
                  "preferredStartTime",
                )
              }
              aria-invalid={Boolean(errors.preferredStartTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.preferredStartTime} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred end time
            </span>
            <Input
              type="time"
              value={draft.preferredEndTime}
              onChange={(event) =>
                patchDraft(
                  "preferredEndTime",
                  event.target.value,
                  "preferredEndTime",
                )
              }
              aria-invalid={Boolean(errors.preferredEndTime)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            <FieldError message={errors.preferredEndTime} />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Time-of-day preference
            </span>
            <Select
              value={draft.studyTimePreference}
              onChange={(event) =>
                patchDraft(
                  "studyTimePreference",
                  event.target.value as StudyTimePreference,
                )
              }
              className="w-full"
            >
              <option value="morning">Morning</option>
              <option value="afternoon">Afternoon</option>
              <option value="evening">Evening</option>
              <option value="flexible">Flexible</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Focus preference
            </span>
            <Select
              value={draft.focusPreference}
              onChange={(event) =>
                patchDraft(
                  "focusPreference",
                  event.target.value as FocusPreference,
                )
              }
              className="w-full"
            >
              <option value="balanced">Balanced blocks</option>
              <option value="pomodoro">Short Pomodoro sprints</option>
              <option value="deep-work">Deep work sessions</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Scheduling strategy
            </span>
            <Select
              value={draft.schedulingStrategy}
              onChange={(event) =>
                patchDraft(
                  "schedulingStrategy",
                  event.target.value as SchedulingStrategy,
                )
              }
              className="w-full"
            >
              <option value="balanced">Balanced rotation</option>
              <option value="deadline-first">Deadline first</option>
              <option value="shortest-first">Shortest tasks first</option>
              <option value="high-priority-first">High priority first</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Default course priority
            </span>
            <Select
              value={draft.defaultCoursePriority}
              onChange={(event) =>
                patchDraft(
                  "defaultCoursePriority",
                  event.target.value as DefaultCoursePriority,
                )
              }
              className="w-full"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </Select>
          </label>

          <div className="sm:col-span-2 flex flex-col gap-3 pt-2 border-t border-border">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex flex-col">
                <span className="text-label-md text-on-surface">
                  Allow multiple sessions per day
                </span>
                <span className="text-body-sm text-text-secondary">
                  Permit splitting daily targets across more than one study block
                </span>
              </div>
              <Checkbox
                checked={draft.allowMultipleSessionsPerDay}
                onCheckedChange={(checked) =>
                  patchDraft("allowMultipleSessionsPerDay", checked)
                }
              />
            </label>

            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div className="flex flex-col">
                <span className="text-label-md text-on-surface">
                  Allow weekend study
                </span>
                <span className="text-body-sm text-text-secondary">
                  Include Saturday and Sunday when planning future schedules
                </span>
              </div>
              <Checkbox
                checked={draft.allowWeekendStudy}
                onCheckedChange={(checked) =>
                  patchDraft("allowWeekendStudy", checked)
                }
              />
            </label>
          </div>
        </div>
      </Card>

      {/* Notifications */}
      <Card className="p-6">
        <CardTitle>Notifications</CardTitle>
        <div className="divide-y divide-border">
          {NOTIFICATION_SETTINGS.map((setting) => {
            const id = setting.id as NotificationPreferenceId;
            return (
              <label
                key={setting.id}
                className="py-3 flex items-center justify-between gap-4 cursor-pointer first:pt-1 last:pb-0"
              >
                <div className="flex flex-col min-w-0">
                  <span className="text-label-md text-on-surface">
                    {setting.title}
                  </span>
                  <span className="text-body-sm text-text-secondary">
                    {setting.description}
                  </span>
                </div>
                <Checkbox
                  checked={draft.notifications[id] ?? setting.defaultEnabled}
                  onCheckedChange={(checked) => toggleNotification(id, checked)}
                />
              </label>
            );
          })}
        </div>
      </Card>

      {/* Appearance */}
      <Card className="p-6">
        <CardTitle>Appearance</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Theme preference
            </span>
            <Select
              value={draft.theme}
              onChange={() => patchDraft("theme", "light")}
              className="w-full"
            >
              <option value="light">Monochrome Light (Default)</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Interface density
            </span>
            <Select
              value={draft.density}
              onChange={(event) =>
                patchDraft("density", event.target.value as InterfaceDensity)
              }
              className="w-full"
            >
              <option value="comfortable">Comfortable</option>
              <option value="compact">Compact</option>
            </Select>
          </label>
        </div>
      </Card>

      <GoogleAccountCard
        googleAuthEnabled={googleAuthEnabled}
        googleConnectedParam={googleConnectedParam}
        oauthErrorCode={oauthErrorCode}
      />

      <DeleteAccountCard />

      <div className="flex flex-wrap items-center gap-4 text-body-sm text-text-secondary pt-1">
        <Link
          href="/privacy"
          className="hover:text-on-surface underline underline-offset-4"
        >
          Privacy Policy
        </Link>
        <Link
          href="/terms"
          className="hover:text-on-surface underline underline-offset-4"
        >
          Terms of Service
        </Link>
      </div>

      <ConfirmDialog
        open={isResetConfirmOpen}
        title="Reset preferences to defaults?"
        description="This will restore all study goals, session durations, break intervals, and notification preferences to their default values. Your courses, tasks, sessions, and availability will not be affected."
        confirmLabel="Reset Preferences"
        onConfirm={handleConfirmReset}
        onCancel={() => setIsResetConfirmOpen(false)}
      />
    </div>
  );
}
