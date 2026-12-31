"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import {
  BookMarked,
  Calendar,
  Check,
  Code2,
  Globe,
  GraduationCap,
  Info,
  Minus,
  PlaySquare,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import type {
  IntegrationDefinition,
  IntegrationIconName,
} from "@/types/integration";

const ICON_MAP: Record<
  IntegrationIconName,
  React.ComponentType<{ className?: string }>
> = {
  "play-square": PlaySquare,
  "code-2": Code2,
  "graduation-cap": GraduationCap,
  "book-marked": BookMarked,
  calendar: Calendar,
  globe: Globe,
};

interface IntegrationDetailDialogProps {
  integration: IntegrationDefinition;
  onClose: () => void;
}

export function IntegrationDetailDialog({
  integration,
  onClose,
}: IntegrationDetailDialogProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const Icon = ICON_MAP[integration.icon];

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  const supportedCapabilities = integration.capabilitySummary.filter(
    (item) => item.supported,
  );
  const unsupportedCapabilities = integration.capabilitySummary.filter(
    (item) => !item.supported,
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="integration-detail-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0">
              <Icon
                className="w-5 h-5 text-on-surface stroke-[1.75]"
                aria-hidden="true"
              />
            </div>
            <div className="flex flex-col min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3
                  id="integration-detail-title"
                  className="font-title text-title-md text-on-surface"
                >
                  {integration.name}
                </h3>
                <Badge
                  variant={
                    integration.defaultStatus === "available"
                      ? "default"
                      : integration.defaultStatus === "requires-backend" ||
                          integration.defaultStatus === "error" ||
                          integration.statusLabel === "Checking status…"
                        ? "outline"
                        : "subtle"
                  }
                >
                  {integration.statusLabel}
                </Badge>
              </div>
              <span className="text-body-sm text-text-secondary">
                {integration.subtitle}
              </span>
            </div>
          </div>

          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label={`Close ${integration.name} details`}
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        <p className="text-body-sm text-on-surface leading-relaxed">
          {integration.description}
        </p>

        {/* Supported Capabilities */}
        <div className="flex flex-col gap-2">
          <h4 className="text-label-md text-on-surface">
            Available capabilities
          </h4>
          <ul className="border border-border rounded divide-y divide-border">
            {supportedCapabilities.map((item) => (
              <li key={item.label} className="p-3 flex items-start gap-2.5">
                <Check
                  className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[2]"
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-0.5">
                  <span className="text-label-sm text-on-surface">
                    {item.label}
                  </span>
                  <span className="text-body-sm text-text-secondary">
                    {item.detail}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* Unsupported Capabilities */}
        {unsupportedCapabilities.length > 0 && (
          <div className="flex flex-col gap-2">
            <h4 className="text-label-md text-on-surface">
              Unsupported or deferred capabilities
            </h4>
            <ul className="border border-border rounded divide-y divide-border bg-surface-subtle/50">
              {unsupportedCapabilities.map((item) => (
                <li key={item.label} className="p-3 flex items-start gap-2.5">
                  <Minus
                    className="w-4 h-4 text-text-secondary mt-0.5 shrink-0 stroke-[2]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-col gap-0.5">
                    <span className="text-label-sm text-on-surface">
                      {item.label}
                    </span>
                    <span className="text-body-sm text-text-secondary">
                      {item.detail}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Configuration / Phase Requirements */}
        <div className="flex flex-col gap-2">
          <h4 className="text-label-md text-on-surface">
            Configuration &amp; requirements
          </h4>
          <div className="rounded border border-border bg-surface-subtle/40 p-3.5 flex flex-col gap-2">
            {integration.setupRequirements.map((req) => (
              <div key={req} className="flex items-start gap-2">
                <Info
                  className="w-3.5 h-3.5 text-text-secondary mt-0.5 shrink-0 stroke-[1.75]"
                  aria-hidden="true"
                />
                <span className="text-body-sm text-text-secondary">{req}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Limitations */}
        {integration.limitations.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <h4 className="text-label-md text-on-surface">Limitations</h4>
            <ul className="list-disc pl-5 flex flex-col gap-1 text-body-sm text-text-secondary">
              {integration.limitations.map((limitation) => (
                <li key={limitation}>{limitation}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <span className="text-label-sm text-text-secondary">
            {integration.id === "youtube"
              ? "Playlist import available · Server status checked live"
              : `Target milestone: ${integration.targetPhase}`}
          </span>
          <div className="flex items-center gap-2.5">
            {integration.manualFallbackHref && integration.manualFallbackLabel && (
              <Link
                href={integration.manualFallbackHref}
                onClick={onClose}
                className={buttonVariants({ variant: "default", size: "sm" })}
              >
                {integration.manualFallbackLabel}
              </Link>
            )}
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
