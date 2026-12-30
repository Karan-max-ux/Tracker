"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookX, Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { CourseCard } from "./course-card";
import type { Course, CourseSummaryStat } from "@/types";

interface CoursesViewProps {
  courses: Course[];
  summaryStats: CourseSummaryStat[];
}

type SortOption = "recent" | "progress" | "deadline";

export function CoursesView({ courses, summaryStats }: CoursesViewProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortOption>("recent");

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
    return filtered;
  }, [courses, search, statusFilter, platformFilter, sortBy]);

  function resetFilters() {
    setSearch("");
    setStatusFilter("all");
    setPlatformFilter("all");
    setSortBy("recent");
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
            <CourseCard key={course.id} course={course} />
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
            No matching courses
          </h3>
          <p className="text-body-md text-text-secondary max-w-md">
            Try clearing your search or status filters, or add a new course to
            your workspace.
          </p>
          <Button variant="outline" onClick={resetFilters} className="mt-2">
            Reset Filters
          </Button>
        </section>
      )}
    </>
  );
}
