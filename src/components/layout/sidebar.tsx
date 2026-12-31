"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart2,
  BookOpen,
  Calendar,
  CheckSquare,
  ChevronsUpDown,
  Clock,
  Database,
  Layers,
  LayoutDashboard,
  LogOut,
  Plug,
  Sliders,
  Sparkles,
  X,
} from "lucide-react";
import { NAV_GROUPS } from "@/data/mock/navigation";
import { MOCK_USER } from "@/data/mock/dashboard";
import { usePreferences } from "@/hooks/use-preferences";
import { authClient } from "@/lib/auth/client";
import { getInitialsFromName } from "@/lib/preferences-service";
import { cn } from "@/lib/utils";
import type { NavItem } from "@/types";

const NAV_ICON_MAP: Record<NavItem["icon"], React.ComponentType<{ className?: string }>> = {
  "layout-dashboard": LayoutDashboard,
  "book-open": BookOpen,
  calendar: Calendar,
  "check-square": CheckSquare,
  "bar-chart-2": BarChart2,
  sparkles: Sparkles,
  clock: Clock,
  sliders: Sliders,
  plug: Plug,
  database: Database,
};

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/dashboard") {
    return pathname === "/dashboard" || pathname === "/";
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

interface SidebarContentProps {
  onNavigate?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
}

export function SidebarContent({
  onNavigate,
  showCloseButton = false,
  onClose,
}: SidebarContentProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { preferences } = usePreferences();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const displayName = preferences.displayName.trim() || "CourseTrack User";
  const initials = getInitialsFromName(displayName);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await authClient.signOut();
    } finally {
      onNavigate?.();
      router.push("/login");
      router.refresh();
      setIsSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col justify-between h-full">
      <div className="flex flex-col gap-6 p-4">
        {/* Brand */}
        <div className="flex items-center justify-between px-2 pt-1">
          <Link
            href="/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <div className="w-7 h-7 rounded bg-primary text-on-primary flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4 stroke-[2]" aria-hidden="true" />
            </div>
            <span className="font-headline text-title-md text-on-surface tracking-tight">
              CourseTrack
            </span>
          </Link>
          {showCloseButton && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close navigation"
              className="lg:hidden p-1.5 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-[120ms]"
            >
              <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Navigation Groups */}
        {NAV_GROUPS.map((group) => (
          <nav
            key={group.title}
            aria-label={`${group.title} navigation`}
            className="flex flex-col gap-1"
          >
            <span className="px-2 pb-1 text-label-sm text-text-secondary">
              {group.title}
            </span>
            {group.items.map((item) => {
              const Icon = NAV_ICON_MAP[item.icon];
              const active = isNavItemActive(pathname, item.href);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "ct-nav-link flex items-center gap-2.5 px-2.5 py-2 rounded text-label-md transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
                    active
                      ? "bg-surface-subtle text-on-surface-subtle font-medium"
                      : "text-text-secondary hover:text-on-surface hover:bg-surface-subtle",
                  )}
                >
                  <Icon
                    className="w-4 h-4 stroke-[1.75] shrink-0"
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        ))}
      </div>

      {/* User Profile Footer */}
      <div className="p-4 border-t border-border">
        <Link
          href="/settings/preferences"
          onClick={onNavigate}
          className="w-full flex items-center justify-between gap-2.5 p-2 rounded hover:bg-surface-subtle transition-colors duration-[120ms] ease-out text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          aria-label={`${displayName}, ${MOCK_USER.workspaceLabel}. Open preferences`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full bg-primary text-on-primary flex items-center justify-center text-label-sm shrink-0">
              {initials}
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-label-md text-on-surface truncate">
                {displayName}
              </span>
              <span className="text-label-sm text-text-secondary truncate">
                {MOCK_USER.workspaceLabel}
              </span>
            </div>
          </div>
          <ChevronsUpDown
            className="w-4 h-4 text-text-secondary shrink-0 stroke-[1.75]"
            aria-hidden="true"
          />
        </Link>
        <button
          type="button"
          onClick={handleSignOut}
          disabled={isSigningOut}
          className="mt-1 w-full flex items-center gap-2.5 px-2.5 py-2 rounded text-label-md text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 cursor-pointer"
        >
          <LogOut className="w-4 h-4 stroke-[1.75] shrink-0" aria-hidden="true" />
          <span>{isSigningOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>
    </div>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden lg:flex lg:flex-col w-64 bg-surface border-r border-border shrink-0 sticky top-0 h-screen overflow-y-auto">
      <SidebarContent />
    </aside>
  );
}
