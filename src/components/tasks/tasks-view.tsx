"use client";

import { useMemo, useState } from "react";
import { CheckCircle, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { TaskCategory, TaskListItem } from "@/types";
import { TaskRow } from "./task-row";

type TaskFilter = "all" | TaskCategory;

const FILTER_TABS: Array<{ id: TaskFilter; label: string }> = [
  { id: "all", label: "All" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
  { id: "overdue", label: "Overdue" },
];

interface TasksViewProps {
  tasks: TaskListItem[];
}

export function TasksView({ tasks }: TasksViewProps) {
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [search, setSearch] = useState("");

  const completedCount = tasks.filter((t) => t.completed).length;
  const overdueCount = tasks.filter((t) => t.status === "Overdue").length;

  const visibleTasks = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tasks.filter((task) => {
      const matchesFilter =
        filter === "all" || task.categories.includes(filter);
      const matchesQuery =
        query === "" ||
        task.title.toLowerCase().includes(query) ||
        task.courseTitle.toLowerCase().includes(query);
      return matchesFilter && matchesQuery;
    });
  }, [tasks, filter, search]);

  return (
    <div className="max-w-[1100px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Tasks"
        description={`Organize your daily learning activities. · ${tasks.length} total · ${completedCount} completed · ${overdueCount} overdue`}
        actions={
          <Button type="button" variant="default">
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Task</span>
          </Button>
        }
      />

      {/* Filters & Search */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Task filters"
          className="inline-flex flex-wrap self-start items-center p-1 rounded bg-surface-subtle border border-border gap-1"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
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

        <div className="relative w-full sm:w-64">
          <span
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
            aria-hidden="true"
          >
            <Search className="w-3.5 h-3.5 stroke-[1.75]" />
          </span>
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tasks or courses..."
            aria-label="Search tasks or courses"
            className="pl-8 pr-3 bg-surface"
          />
        </div>
      </section>

      {/* Notion-style Task List */}
      <section className="bg-surface border border-border rounded-md overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-4 px-5 py-3 bg-surface-subtle border-b border-border text-label-sm text-secondary">
          <div className="col-span-5">Task</div>
          <div className="col-span-2">Scheduled</div>
          <div className="col-span-1">Est.</div>
          <div className="col-span-2">Priority</div>
          <div className="col-span-2 text-right">Status</div>
        </div>

        {visibleTasks.length > 0 ? (
          <div className="divide-y divide-border">
            {visibleTasks.map((task) => (
              <TaskRow key={task.id} task={task} />
            ))}
          </div>
        ) : (
          <div className="p-10 text-center flex flex-col items-center gap-2">
            <CheckCircle
              className="w-6 h-6 text-text-secondary stroke-[1.75]"
              aria-hidden="true"
            />
            <p className="font-title text-title-md text-on-surface">
              No tasks in this view
            </p>
            <p className="text-body-sm text-text-secondary">
              You&apos;re all caught up for this filter.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
