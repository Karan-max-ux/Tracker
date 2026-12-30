"use client";

import { useState } from "react";
import { AvailabilityProvider } from "@/hooks/use-availability";
import { CoursesProvider } from "@/hooks/use-courses";
import { PreferencesProvider } from "@/hooks/use-preferences";
import { StudySessionsProvider } from "@/hooks/use-study-sessions";
import { TasksProvider } from "@/hooks/use-tasks";
import { useMobileDrawer } from "@/hooks/use-mobile-drawer";
import { MobileDrawer } from "./mobile-drawer";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const drawer = useMobileDrawer();
  const [searchQuery, setSearchQuery] = useState("");

  return (
    <CoursesProvider>
      <TasksProvider>
        <StudySessionsProvider>
          <AvailabilityProvider>
            <PreferencesProvider>
              <div className="min-h-screen flex bg-background text-on-background">
                <MobileDrawer isOpen={drawer.isOpen} onClose={drawer.close} />
                <Sidebar />
                <div className="flex-1 flex flex-col min-w-0">
                  <Topbar
                    onOpenDrawer={drawer.open}
                    searchQuery={searchQuery}
                    onSearchChange={setSearchQuery}
                  />
                  <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1200px] w-full mx-auto flex flex-col gap-6">
                    {children}
                  </main>
                </div>
              </div>
            </PreferencesProvider>
          </AvailabilityProvider>
        </StudySessionsProvider>
      </TasksProvider>
    </CoursesProvider>
  );
}
