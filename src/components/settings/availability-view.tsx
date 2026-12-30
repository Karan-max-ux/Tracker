"use client";

import { useState } from "react";
import { CheckCircle2, Plus } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { AvailabilityDayWindow, PersonalCommitment } from "@/types";

interface AvailabilityViewProps {
  initialWindows: AvailabilityDayWindow[];
  commitments: PersonalCommitment[];
}

export function AvailabilityView({
  initialWindows,
  commitments,
}: AvailabilityViewProps) {
  const [windows, setWindows] = useState<AvailabilityDayWindow[]>(initialWindows);
  const [showSavedBanner, setShowSavedBanner] = useState(false);

  function toggleDay(dayId: string) {
    setWindows((prev) =>
      prev.map((item) =>
        item.id === dayId ? { ...item, enabled: !item.enabled } : item,
      ),
    );
    setShowSavedBanner(false);
  }

  return (
    <div className="max-w-[1000px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Study Availability"
        description="Tell CourseTrack when you are available to study."
        actions={
          <Button
            type="button"
            variant="default"
            onClick={() => setShowSavedBanner(true)}
          >
            Save Availability
          </Button>
        }
      />

      {showSavedBanner && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-primary flex items-center gap-2 text-body-sm text-on-surface"
        >
          <CheckCircle2
            className="w-4 h-4 text-on-surface stroke-[1.75] shrink-0"
            aria-hidden="true"
          />
          <span>
            Availability and study schedule preferences saved (UI preview only —
            no persistence).
          </span>
        </div>
      )}

      {/* Weekly Study Windows */}
      <Card className="p-6">
        <div className="flex flex-col gap-1">
          <CardTitle>Weekly Study Windows</CardTitle>
          <p className="text-body-sm text-text-secondary">
            Configure your available study hours for each day of the week.
          </p>
        </div>

        <div className="divide-y divide-border">
          {windows.map((windowItem) => (
            <div
              key={windowItem.id}
              className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <label className="flex items-center gap-3 w-36 cursor-pointer">
                <Checkbox
                  checked={windowItem.enabled}
                  onCheckedChange={() => toggleDay(windowItem.id)}
                  aria-label={`Available on ${windowItem.day}`}
                />
                <span
                  className={cn(
                    "text-label-md",
                    windowItem.enabled
                      ? "text-on-surface"
                      : "text-text-secondary",
                  )}
                >
                  {windowItem.day}
                </span>
              </label>

              {windowItem.enabled ? (
                <div className="flex flex-wrap items-center gap-2">
                  <Input
                    type="time"
                    defaultValue={windowItem.startTime}
                    aria-label={`${windowItem.day} start time`}
                    className="w-auto px-2.5 py-1.5 bg-surface tabular-nums"
                  />
                  <span className="text-text-secondary text-body-sm">to</span>
                  <Input
                    type="time"
                    defaultValue={windowItem.endTime}
                    aria-label={`${windowItem.day} end time`}
                    className="w-auto px-2.5 py-1.5 bg-surface tabular-nums"
                  />
                  <span className="text-label-sm text-text-secondary ml-2 hidden md:inline">
                    {windowItem.note === "Unavailable"
                      ? "Break: 15 min"
                      : windowItem.note}
                  </span>
                </div>
              ) : (
                <span className="text-body-sm text-text-secondary">
                  Unavailable
                </span>
              )}
            </div>
          ))}
        </div>
      </Card>

      {/* Personal Commitments */}
      <Card className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <CardTitle>Personal Commitments</CardTitle>
            <p className="text-body-sm text-text-secondary">
              Blocked periods excluded from automatic study scheduling.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm">
            <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Add Commitment</span>
          </Button>
        </div>

        <div className="divide-y divide-border border border-border rounded overflow-hidden">
          {commitments.map((commitment) => (
            <div
              key={commitment.id}
              className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-3">
                <Badge variant="subtle">{commitment.category}</Badge>
                <span className="text-label-md text-on-surface">
                  {commitment.title}
                </span>
              </div>
              <span className="text-body-sm text-text-secondary tabular-nums">
                {commitment.scheduleLabel}
              </span>
            </div>
          ))}
        </div>
      </Card>

      {/* Study Preferences */}
      <Card className="p-6">
        <CardTitle>Study Preferences</CardTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred session duration
            </span>
            <Select defaultValue="45" className="w-full">
              <option value="45">45 minutes</option>
              <option value="30">30 minutes</option>
              <option value="60">60 minutes</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Maximum daily study hours
            </span>
            <Select defaultValue="3" className="w-full">
              <option value="3">3 hours</option>
              <option value="4">4 hours</option>
              <option value="5">5 hours</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred break duration
            </span>
            <Select defaultValue="15" className="w-full">
              <option value="15">15 minutes</option>
              <option value="10">10 minutes</option>
              <option value="5">5 minutes</option>
            </Select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred study time
            </span>
            <Select defaultValue="morning" className="w-full">
              <option value="morning">Morning (08:00 – 12:00)</option>
              <option value="afternoon">Afternoon (13:00 – 17:00)</option>
              <option value="evening">Evening (18:00 – 22:00)</option>
            </Select>
          </label>
        </div>
      </Card>
    </div>
  );
}
