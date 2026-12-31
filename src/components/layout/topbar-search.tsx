"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, CheckSquare, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useCourses } from "@/hooks/use-courses";
import { useTasks } from "@/hooks/use-tasks";
import { searchWorkspaceItems } from "@/lib/workspace-ui-helpers";
import { cn } from "@/lib/utils";

interface TopbarSearchProps {
  query: string;
  onQueryChange: (value: string) => void;
}

export function TopbarSearch({ query, onQueryChange }: TopbarSearchProps) {
  const router = useRouter();
  const { courses } = useCourses();
  const { tasks } = useTasks();

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const results = useMemo(
    () => searchWorkspaceItems(query, courses, tasks),
    [query, courses, tasks],
  );

  const showPopover = isOpen && query.trim().length > 0;

  useEffect(() => {
    if (!showPopover) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        setActiveIndex(-1);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleDocumentKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleDocumentKeyDown);
    };
  }, [showPopover]);

  function closePopover() {
    setIsOpen(false);
    setActiveIndex(-1);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closePopover();
      return;
    }

    if (!showPopover || results.all.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev < results.all.length - 1 ? prev + 1 : 0,
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        prev > 0 ? prev - 1 : results.all.length - 1,
      );
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      const target = results.all[activeIndex];
      if (target) {
        closePopover();
        router.push(target.href);
      }
    }
  }

  const activeDescendantId =
    showPopover && activeIndex >= 0 && results.all[activeIndex]
      ? `topbar-search-option-${results.all[activeIndex].id}`
      : undefined;

  return (
    <div
      ref={containerRef}
      className="relative hidden sm:flex items-center w-64"
    >
      <span
        className="absolute left-3 text-text-secondary pointer-events-none"
        aria-hidden="true"
      >
        <Search className="w-3.5 h-3.5 stroke-[1.75]" />
      </span>
      <Input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={showPopover}
        aria-controls="topbar-search-results"
        aria-autocomplete="list"
        aria-activedescendant={activeDescendantId}
        value={query}
        onFocus={() => setIsOpen(true)}
        onChange={(event) => {
          onQueryChange(event.target.value);
          setIsOpen(true);
          setActiveIndex(-1);
        }}
        onKeyDown={handleKeyDown}
        placeholder="Search courses, tasks..."
        aria-label="Search courses and tasks"
        className={cn("pl-8", query ? "pr-8" : "pr-3")}
      />
      {query && (
        <button
          type="button"
          onClick={() => {
            onQueryChange("");
            setActiveIndex(-1);
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute right-2 p-1 rounded text-text-secondary hover:text-on-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
        </button>
      )}

      {showPopover && (
        <div
          id="topbar-search-results"
          role="listbox"
          aria-label="Search results"
          className="absolute top-full right-0 mt-1.5 w-80 max-w-[calc(100vw-2rem)] max-h-96 overflow-y-auto bg-surface border border-border rounded-md p-2 flex flex-col gap-2 z-40"
        >
          {results.all.length === 0 ? (
            <div className="px-3 py-4 text-center text-body-sm text-text-secondary">
              No matching courses or tasks.
            </div>
          ) : (
            <>
              {results.courses.length > 0 && (
                <div className="flex flex-col gap-0.5">
                  <span className="px-2.5 py-1 text-label-sm text-text-secondary">
                    Courses
                  </span>
                  {results.courses.map((item) => {
                    const globalIdx = results.all.indexOf(item);
                    const active = globalIdx === activeIndex;
                    return (
                      <Link
                        key={item.id}
                        id={`topbar-search-option-${item.id}`}
                        role="option"
                        aria-selected={active}
                        href={item.href}
                        onClick={closePopover}
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        className={cn(
                          "px-2.5 py-2 rounded flex items-start gap-2.5 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          active
                            ? "bg-surface-subtle text-on-surface"
                            : "hover:bg-surface-subtle/70 text-on-surface",
                        )}
                      >
                        <BookOpen
                          className="w-4 h-4 text-text-secondary mt-0.5 shrink-0 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-label-md truncate">
                            {item.title}
                          </span>
                          <span className="text-label-sm text-text-secondary truncate">
                            {item.subtitle}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}

              {results.tasks.length > 0 && (
                <div className="flex flex-col gap-0.5 pt-1 border-t border-border first:border-t-0 first:pt-0">
                  <span className="px-2.5 py-1 text-label-sm text-text-secondary">
                    Tasks
                  </span>
                  {results.tasks.map((item) => {
                    const globalIdx = results.all.indexOf(item);
                    const active = globalIdx === activeIndex;
                    return (
                      <Link
                        key={item.id}
                        id={`topbar-search-option-${item.id}`}
                        role="option"
                        aria-selected={active}
                        href={item.href}
                        onClick={closePopover}
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        className={cn(
                          "px-2.5 py-2 rounded flex items-start gap-2.5 transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                          active
                            ? "bg-surface-subtle text-on-surface"
                            : "hover:bg-surface-subtle/70 text-on-surface",
                        )}
                      >
                        <CheckSquare
                          className="w-4 h-4 text-text-secondary mt-0.5 shrink-0 stroke-[1.75]"
                          aria-hidden="true"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-label-md truncate">
                            {item.title}
                          </span>
                          <span className="text-label-sm text-text-secondary truncate">
                            {item.subtitle}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
