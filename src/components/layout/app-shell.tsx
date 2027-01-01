"use client";

import { useState } from "react";
import { AvailabilityProvider, useAvailability } from "@/hooks/use-availability";
import { CoursesProvider, useCourses } from "@/hooks/use-courses";
import { PreferencesProvider, usePreferences } from "@/hooks/use-preferences";
import {
  StorageModeProvider,
  type StorageMode,
} from "@/hooks/use-storage-mode";
import {
  StudySessionsProvider,
  useStudySessions,
} from "@/hooks/use-study-sessions";
import { TasksProvider, useTasks } from "@/hooks/use-tasks";
import { StoreErrorBanner } from "@/components/ui/store-status-notice";
import { useMobileDrawer } from "@/hooks/use-mobile-drawer";
import { MobileDrawer } from "./mobile-drawer";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

interface AppShellProps {
  children: React.ReactNode;
  storageMode?: StorageMode;
  defaultDisplayName?: string;
}

function AppShellFrame({ children }: { children: React.ReactNode }) {
  const drawer = useMobileDrawer();
  const { preferences, loadError: prefsError, reload: reloadPrefs } = usePreferences();
  const { loadError: coursesError, reload: reloadCourses } = useCourses();
  const { loadError: tasksError, reload: reloadTasks } = useTasks();
  const { loadError: sessionsError, reload: reloadSessions } = useStudySessions();
  const { loadError: availError, reload: reloadAvail } = useAvailability();
  const [searchQuery, setSearchQuery] = useState("");

  const activeLoadError =
    coursesError || tasksError || sessionsError || availError || prefsError;

  function handleRetryAll() {
    if (coursesError) void reloadCourses();
    if (tasksError) void reloadTasks();
    if (sessionsError) void reloadSessions();
    if (availError) void reloadAvail();
    if (prefsError) void reloadPrefs();
  }

  return (
    <div
      data-density={preferences.density}
      className="min-h-screen flex bg-background text-on-background"
    >
      <MobileDrawer isOpen={drawer.isOpen} onClose={drawer.close} />
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          onOpenDrawer={drawer.open}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
        />
        <main className="ct-main flex-1 p-4 sm:p-6 lg:p-8 max-w-[1200px] w-full mx-auto flex flex-col gap-6">
          {activeLoadError && (
            <StoreErrorBanner
              message={activeLoadError}
              onRetry={handleRetryAll}
            />
          )}
          {children}
        </main>
      </div>
    </div>
  );
}

export function AppShell({
  children,
  storageMode = "database",
  defaultDisplayName,
}: AppShellProps) {
  return (
    <StorageModeProvider mode={storageMode}>
      <CoursesProvider>
        <TasksProvider>
          <StudySessionsProvider>
            <AvailabilityProvider>
              <PreferencesProvider defaultDisplayName={defaultDisplayName}>
                <AppShellFrame>{children}</AppShellFrame>
              </PreferencesProvider>
            </AvailabilityProvider>
          </StudySessionsProvider>
        </TasksProvider>
      </CoursesProvider>
    </StorageModeProvider>
  );
}
