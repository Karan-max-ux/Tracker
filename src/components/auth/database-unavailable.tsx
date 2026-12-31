"use client";

import { Database, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DatabaseUnavailableView() {
  return (
    <div className="min-h-screen bg-background text-on-background flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-surface border border-border rounded-lg p-6 sm:p-8 flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-surface-subtle border border-border flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-on-surface stroke-[1.75]" aria-hidden="true" />
          </div>
          <div className="flex flex-col">
            <h1 className="text-title-md text-on-surface">
              Database unavailable
            </h1>
            <p className="text-body-sm text-text-secondary">
              CourseTrack cannot verify your session right now.
            </p>
          </div>
        </div>

        <p className="text-body-sm text-text-secondary leading-relaxed">
          Your browser-stored workspace data has not been changed or deleted.
          Check that PostgreSQL is running and try again.
        </p>

        <div className="flex items-center gap-3">
          <Button
            type="button"
            variant="default"
            onClick={() => window.location.reload()}
            className="gap-2"
          >
            <RefreshCw className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
            Try again
          </Button>
        </div>
      </div>
    </div>
  );
}
