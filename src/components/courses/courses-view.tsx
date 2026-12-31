"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AlertCircle, BookX, Plus, Search, X } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  StoreErrorBanner,
  StoreLoadingState,
} from "@/components/ui/store-status-notice";
import { useCourses } from "@/hooks/use-courses";
import type { CourseRecord } from "@/types/course";
import { CourseCard } from "./course-card";

type SortOption = "recent" | "progress" | "deadline";

export function CoursesView() {
  const {
    courses,
    summary,
    isLoading,
    loadError,
    storageError,
    reload,
    clearStorageError,
    deleteCourse,
  } = useCourses();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");
  const [courseToDelete, setCourseToDelete] = useState<CourseRecord | null>(
    null,
  );
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);

  const summaryStats = useMemo(
    () => [
      {
        id: "total-courses",
        label: "Total Courses",
        value: String(summary.totalCourses),
      },
      {
        id: "active-courses",
        label: "Active Courses",
        value: String(summary.activeCourses),
      },
      {
        id: "completed-courses",
        label: "Completed",
        value: String(summary.completedCourses),
      },
      {
        id: "total-remaining",
        label: "Total Remaining",
        value: `${summary.totalRemainingHours}h`,
      },
    ],
    [summary],
  );

  const filteredCourses = useMemo(() => {
    const query = search.trim().toLowerCase();

    const filtered = courses.filter((course) => {
      const matchesName =
        query === "" ||
        course.title.toLowerCase().includes(query) ||
        course.category.toLowerCase().includes(query) ||
        course.instructor.toLowerCase().includes(query);
      const matchesStatus =
        statusFilter === "all" || course.status === statusFilter;
      const matchesPlatform =
        platformFilter === "all" || course.platform === platformFilter;

      return matchesName && matchesStatus && matchesPlatform;
    });

    if (sortBy === "progress") {
      return [...filtered].sort((a, b) => b.progress - a.progress);
    }
    if (sortBy === "deadline") {
      return [...filtered].sort((a, b) =>
        a.targetDate.localeCompare(b.targetDate),
      );
    }
    return [...filtered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [courses, search, statusFilter, platformFilter, sortBy]);

  function resetFilters() {
    setSearch("");
    setStatusFilter("all");
    setPlatformFilter("all");
    setSortBy("recent");
  }

  async function handleConfirmDelete() {
    if (!courseToDelete) return;
    const deletedTitle = courseToDelete.title;
    const ok = await deleteCourse(courseToDelete.id);
    if (!ok) {
      setCourseToDelete(null);
      return;
    }
    setCourseToDelete(null);
    setFeedbackMessage(`Deleted "${deletedTitle}".`);
  }

  return (
    <>
      <PageHeader
        title="My Courses"
        description="Manage your learning journey in one place."
        actions={
          <Link href="/courses/new" className={buttonVariants()}>
            <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            <span>Add Course</span>
          </Link>
        }
      />

      {loadError && (
        <StoreErrorBanner message={loadError} onRetry={() => void reload()} />
      )}

      {isLoading && courses.length === 0 && (
        <StoreLoadingState label="Loading courses..." />
      )}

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
            aria-label="Dismiss message"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {feedbackMessage && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface border border-border flex items-center justify-between gap-3 text-body-sm text-on-surface"
        >
          <span>{feedbackMessage}</span>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded hover:bg-surface-subtle cursor-pointer"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Summary Strip */}
      <section
        aria-label="Course summary"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        {summaryStats.map((stat) => (
          <div
            key={stat.id}
            className="bg-surface border border-border rounded-md p-4 flex flex-col gap-1"
          >
            <span className="text-label-sm text-text-secondary">
              {stat.label}
            </span>
            <span className="font-headline text-headline-md text-on-surface tabular-nums">
              {stat.value}
            </span>
          </div>
        ))}
      </section>

      {/* Search & Filters */}
      <section
        aria-label="Filter and sort courses"
        className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3"
      >
        <div className="relative flex-1 max-w-sm">
          <span
            className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
            aria-hidden="true"
          >
            <Search className="w-4 h-4 stroke-[1.75]" />
          </span>
          <Input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by course name..."
            aria-label="Search by course name"
            className="pl-9 pr-3 py-2 bg-surface text-body-md"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Select
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
            aria-label="Filter by status"
            className="text-label-md"
          >
            <option value="all">Status: All</option>
            <option value="In Progress">In Progress</option>
            <option value="Not Started">Not Started</option>
            <option value="Completed">Completed</option>
            <option value="Paused">Paused</option>
          </Select>

          <Select
            value={platformFilter}
            onChange={(event) => setPlatformFilter(event.target.value)}
            aria-label="Filter by platform"
            className="text-label-md"
          >
            <option value="all">Platform: All</option>
            <option value="Apna College">Apna College</option>
            <option value="Udemy">Udemy</option>
            <option value="Coursera">Coursera</option>
            <option value="YouTube">YouTube</option>
            <option value="Other">Other</option>
          </Select>

          <Select
            value={sortBy}
            onChange={(event) => setSortBy(event.target.value as SortOption)}
            aria-label="Sort courses"
            className="text-label-md"
          >
            <option value="recent">Sort: Recently added</option>
            <option value="progress">Sort: Progress</option>
            <option value="deadline">Sort: Deadline</option>
          </Select>
        </div>
      </section>

      {/* Course Grid or Empty State */}
      {filteredCourses.length > 0 ? (
        <section
          aria-label="Courses list"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 items-stretch"
        >
          {filteredCourses.map((course) => (
            <CourseCard
              key={course.id}
              course={course}
              onRequestDelete={setCourseToDelete}
            />
          ))}
        </section>
      ) : (
        <section className="bg-surface border border-border rounded-md p-12 flex flex-col items-center text-center gap-3">
          <div className="w-10 h-10 rounded-full bg-surface-subtle border border-border flex items-center justify-center">
            <BookX
              className="w-5 h-5 text-secondary stroke-[1.75]"
              aria-hidden="true"
            />
          </div>
          <h3 className="font-title text-title-md text-on-surface">
            {courses.length === 0 ? "No courses yet" : "No matching courses"}
          </h3>
          <p className="text-body-md text-text-secondary max-w-md">
            {courses.length === 0
              ? "Add your first course to start tracking modules, lessons, and study progress."
              : "Try clearing your search or status filters, or add a new course to your workspace."}
          </p>
          {courses.length === 0 ? (
            <Link href="/courses/new" className={buttonVariants()}>
              <Plus className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
              <span>Add Course</span>
            </Link>
          ) : (
            <Button variant="outline" onClick={resetFilters} className="mt-2">
              Reset Filters
            </Button>
          )}
        </section>
      )}

      <ConfirmDialog
        open={courseToDelete !== null}
        title="Delete course?"
        description={
          courseToDelete
            ? `This will permanently remove "${courseToDelete.title}" and all of its modules and lesson progress from your browser.`
            : ""
        }
        confirmLabel="Delete Course"
        onConfirm={handleConfirmDelete}
        onCancel={() => setCourseToDelete(null)}
      />
    </>
  );
}
