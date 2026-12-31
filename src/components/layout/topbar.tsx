"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { ROUTE_META } from "@/data/mock/navigation";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { getInitialsFromName } from "@/lib/preferences-service";
import { TopbarNotifications } from "./topbar-notifications";
import { TopbarSearch } from "./topbar-search";

interface TopbarProps {
  onOpenDrawer: () => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
}

function resolveRouteMeta(
  pathname: string,
  getCourse: (id: string) => { title: string } | undefined,
) {
  if (ROUTE_META[pathname]) {
    return ROUTE_META[pathname];
  }

  if (pathname.startsWith("/courses/")) {
    const id = pathname.replace("/courses/", "").split("/")[0];
    const course = getCourse(id);
    return {
      title: course ? course.title : "Course Details",
      breadcrumbs: [{ label: "My Courses", href: "/courses" }],
      showSearch: false,
    };
  }

  return { title: "CourseTrack", showSearch: false };
}

export function Topbar({
  onOpenDrawer,
  searchQuery,
  onSearchChange,
}: TopbarProps) {
  const pathname = usePathname();
  const { getCourse } = useCourses();
  const { preferences } = usePreferences();
  const displayName = preferences.displayName.trim() || "CourseTrack User";
  const initials = getInitialsFromName(displayName);
  const meta = resolveRouteMeta(pathname, getCourse);

  return (
    <header className="ct-topbar h-16 bg-surface border-b border-border px-4 lg:px-8 flex items-center justify-between gap-4 sticky top-0 z-20 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label="Open navigation"
          aria-controls="mobile-navigation-drawer"
          className="lg:hidden p-2 rounded border border-border text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary shrink-0"
        >
          <Menu className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-label-md min-w-0"
        >
          {meta.breadcrumbs?.map((crumb) => (
            <span key={crumb.label} className="flex items-center gap-2 shrink-0">
              {crumb.href ? (
                <Link
                  href={crumb.href}
                  className="text-text-secondary hover:text-on-surface transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="text-text-secondary">{crumb.label}</span>
              )}
              <span className="text-text-secondary" aria-hidden="true">
                /
              </span>
            </span>
          ))}
          <span
            aria-current="page"
            className="font-title text-title-md text-on-surface truncate"
          >
            {meta.title}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {meta.showSearch && (
          <TopbarSearch query={searchQuery} onQueryChange={onSearchChange} />
        )}

        <TopbarNotifications />

        <div
          className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center text-label-sm shrink-0"
          aria-label={displayName}
          title={displayName}
        >
          {initials}
        </div>
      </div>
    </header>
  );
}
