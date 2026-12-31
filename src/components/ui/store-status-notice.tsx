"use client";

import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export function StoreLoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="p-6 rounded-md border border-border bg-surface flex items-center justify-center gap-2.5 text-body-sm text-text-secondary"
    >
      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function StoreErrorBanner({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="p-4 rounded-md border border-primary bg-surface flex flex-wrap items-center justify-between gap-3 text-body-sm text-on-surface"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle
          className="w-4 h-4 shrink-0 mt-0.5 stroke-[1.75]"
          aria-hidden="true"
        />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          <RefreshCw className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          <span>Retry</span>
        </Button>
      )}
    </div>
  );
}
