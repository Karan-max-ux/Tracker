"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CALENDAR_DAY_SESSIONS,
  CALENDAR_DAY_TITLE,
  CALENDAR_MONTH_CELLS,
  CALENDAR_MONTH_LABEL,
  CALENDAR_TIME_ROWS,
  CALENDAR_WEEK_DAYS,
  CALENDAR_WEEK_SUMMARY,
} from "@/data/mock/calendar";
import { cn } from "@/lib/utils";
import type { CalendarViewMode } from "@/types";
import { CalendarDayView } from "./calendar-day-view";
import { CalendarMonthView } from "./calendar-month-view";
import { CalendarSidebar } from "./calendar-sidebar";
import { CalendarWeekView } from "./calendar-week-view";

const VIEW_TABS: Array<{ id: CalendarViewMode; label: string }> = [
  { id: "day", label: "Day" },
  { id: "week", label: "Week" },
  { id: "month", label: "Month" },
];

export function CalendarView() {
  const [view, setView] = useState<CalendarViewMode>("week");

  return (
    <>
      {/* Calendar Header & Controls */}
      <section className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-headline text-headline-lg text-on-surface">
            {CALENDAR_MONTH_LABEL}
          </h2>
          <div className="inline-flex items-center rounded border border-border bg-surface overflow-hidden">
            <button
              type="button"
              aria-label="Previous week"
              className="p-1.5 text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
            >
              <ChevronLeft
                className="w-4 h-4 stroke-[1.75]"
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              className="px-3 py-1 text-label-md text-on-surface border-x border-border hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
            >
              Today
            </button>
            <button
              type="button"
              aria-label="Next week"
              className="p-1.5 text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary cursor-pointer"
            >
              <ChevronRight
                className="w-4 h-4 stroke-[1.75]"
                aria-hidden="true"
              />
            </button>
          </div>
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

          <Button type="button" variant="default">
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Session</span>
          </Button>
        </div>
      </section>

      {/* Main Calendar Grid + Summary Sidebar */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-9 bg-surface border border-border rounded-md overflow-hidden">
          {view === "week" && (
            <CalendarWeekView
              days={CALENDAR_WEEK_DAYS}
              rows={CALENDAR_TIME_ROWS}
            />
          )}
          {view === "day" && (
            <CalendarDayView
              title={CALENDAR_DAY_TITLE}
              sessions={CALENDAR_DAY_SESSIONS}
            />
          )}
          {view === "month" && (
            <CalendarMonthView cells={CALENDAR_MONTH_CELLS} />
          )}
        </div>

        <CalendarSidebar metrics={CALENDAR_WEEK_SUMMARY} />
      </section>
    </>
  );
}
