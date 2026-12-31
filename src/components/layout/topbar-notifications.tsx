"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Bell, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { useStudySessions } from "@/hooks/use-study-sessions";
import { useTasks } from "@/hooks/use-tasks";
import { formatDateWithPreference } from "@/lib/date";
import { buildNotificationItems } from "@/lib/workspace-ui-helpers";

export function TopbarNotifications() {
  const { courses } = useCourses();
  const { tasks, todayDate: taskToday } = useTasks();
  const { sessions, todayDate: sessionToday } = useStudySessions();
  const { preferences } = usePreferences();

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const todayDate = taskToday || sessionToday;

  const items = useMemo(() => {
    const raw = buildNotificationItems({
      tasks,
      courses,
      sessions,
      notifications: preferences.notifications,
      todayDate,
      dateFormat: preferences.dateFormat,
    });
    return raw.map((item) =>
      item.kind === "overdue-task"
        ? {
            ...item,
            detail: `Due ${formatDateWithPreference(
              item.detail.replace("Due ", ""),
              preferences.dateFormat,
            )}`,
          }
        : item,
    );
  }, [tasks, courses, sessions, preferences.notifications, todayDate, preferences.dateFormat]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const hasItems = items.length > 0;

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-label={
          hasItems
            ? `Notifications (${items.length} items)`
            : "Notifications (no items)"
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls="topbar-notifications-popover"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative inline-flex items-center justify-center w-9 h-9 rounded bg-surface border border-border text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
      >
        <Bell className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
        {hasItems && (
          <span
            data-testid="notifications-dot"
            className="absolute top-2 right-2 w-1.5 h-1.5 rounded-full bg-primary"
            aria-hidden="true"
          />
        )}
      </button>

      {isOpen && (
        <div
          id="topbar-notifications-popover"
          role="dialog"
          aria-label="Notifications"
          className="fixed sm:absolute right-4 sm:right-0 top-16 sm:top-full mt-0 sm:mt-1.5 w-80 max-w-[calc(100vw-2rem)] max-h-96 overflow-y-auto bg-surface border border-border rounded-md p-3 flex flex-col gap-2.5 z-40"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
            <span className="font-title text-label-lg text-on-surface">
              Notifications
            </span>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
              aria-label="Close notifications"
              className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <X className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            </button>
          </div>

          {!hasItems ? (
            <p className="py-4 text-center text-body-sm text-text-secondary">
              You&apos;re all caught up.
            </p>
          ) : (
            <ul className="flex flex-col gap-1.5">
              {items.map((item) => (
                <li key={item.id}>
                  <Link
                    href={item.href}
                    onClick={() => setIsOpen(false)}
                    className="p-2.5 rounded border border-border hover:border-border-strong hover:bg-surface-subtle/60 flex flex-col gap-1 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-label-md text-on-surface truncate">
                        {item.title}
                      </span>
                      <Badge
                        variant={
                          item.kind === "overdue-task" ? "default" : "subtle"
                        }
                        className="shrink-0"
                      >
                        {item.badge}
                      </Badge>
                    </div>
                    <span className="text-body-sm text-text-secondary tabular-nums">
                      {item.detail}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}

          <div className="pt-2 border-t border-border flex justify-end">
            <Link
              href="/settings/preferences"
              onClick={() => setIsOpen(false)}
              className="text-label-sm text-text-secondary hover:text-on-surface underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              Notification preferences
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
