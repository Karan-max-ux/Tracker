"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  BookMarked,
  Calendar,
  Code2,
  Globe,
  GraduationCap,
  Info,
  PlaySquare,
  X,
} from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select } from "@/components/ui/select";
import { useIntegrations } from "@/hooks/use-integrations";
import { useYouTubeApiStatus } from "@/hooks/use-youtube-status";
import { isNoticeDismissed } from "@/lib/integration-service";
import { resolveYouTubeIntegration } from "@/lib/integrations/registry";
import type { CoursePlatform } from "@/types";
import type {
  IntegrationIconName,
  IntegrationProvider,
} from "@/types/integration";
import { IntegrationDetailDialog } from "./integration-detail-dialog";

const INTEGRATION_ICON_MAP: Record<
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

const LOCAL_FIRST_NOTICE_ID = "local-first-integrations-v1";

export function IntegrationsView() {
  const {
    integrations,
    preferences,
    isHydrated,
    isLoading,
    loadError,
    storageError,
    reload,
    setPreferredImportPlatform,
    setAutoDetectPlatformFromUrl,
    setShowManualFallbackTips,
    dismissNotice,
    restoreNotices,
    clearStorageError,
  } = useIntegrations();

  const youtubeStatus = useYouTubeApiStatus();
  const [selectedIntegrationId, setSelectedIntegrationId] =
    useState<IntegrationProvider | null>(null);

  const resolvedIntegrations = useMemo(
    () =>
      integrations.map((integration) =>
        integration.id === "youtube"
          ? resolveYouTubeIntegration(integration, youtubeStatus)
          : integration,
      ),
    [integrations, youtubeStatus],
  );

  const selectedIntegration = useMemo(
    () =>
      selectedIntegrationId
        ? (resolvedIntegrations.find(
            (item) => item.id === selectedIntegrationId,
          ) ?? null)
        : null,
    [resolvedIntegrations, selectedIntegrationId],
  );

  const showLocalNotice =
    isHydrated && !isNoticeDismissed(preferences, LOCAL_FIRST_NOTICE_ID);

  return (
    <div className="max-w-[1000px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Integrations"
        description="Review platform capabilities, honest connection requirements, and local URL import preferences."
      />

      {loadError && (
        <div
          role="alert"
          className="bg-surface border border-primary rounded-md p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-body-sm text-on-surface">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{loadError}</span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void reload()}
          >
            Retry
          </Button>
        </div>
      )}

      {isLoading && (
        <p className="text-body-sm text-text-secondary" role="status">
          Loading integration preferences...
        </p>
      )}

      {storageError && (
        <div
          role="alert"
          className="bg-surface border border-primary rounded-md p-4 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2 text-body-sm text-on-surface">
            <AlertCircle
              className="w-4 h-4 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <span>{storageError}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clearStorageError}
          >
            Dismiss
          </Button>
        </div>
      )}

      {showLocalNotice && (
        <div
          role="status"
          className="bg-surface border border-border rounded-md p-4 flex items-start justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <Info
              className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
              aria-hidden="true"
            />
            <div className="flex flex-col gap-0.5">
              <span className="text-label-md text-on-surface">
                Local-first mode — no external accounts connected
              </span>
              <span className="text-body-sm text-text-secondary">
                Only harmless UI preferences are saved in your browser. API keys,
                OAuth tokens, and live connections are never stored in localStorage.
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => dismissNotice(LOCAL_FIRST_NOTICE_ID)}
            aria-label="Dismiss local-first notice"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Provider Cards */}
      <section
        aria-label="Platform integrations"
        className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch"
      >
        {resolvedIntegrations.map((integration) => {
          const Icon = INTEGRATION_ICON_MAP[integration.icon];
          const isAvailable = integration.defaultStatus === "available";
          const isRequiresBackend =
            integration.defaultStatus === "requires-backend" ||
            integration.defaultStatus === "error" ||
            integration.statusLabel === "Checking status…";
          const isManualOnly =
            integration.defaultStatus === "manual-only" ||
            integration.defaultStatus === "manual-import-available";

          return (
            <article
              key={integration.id}
              className="bg-surface border border-border rounded-md p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0">
                      <Icon
                        className="w-5 h-5 text-on-surface stroke-[1.75]"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <h3 className="font-title text-title-md text-on-surface truncate">
                        {integration.name}
                      </h3>
                      <span className="text-body-sm text-text-secondary truncate">
                        {integration.subtitle}
                      </span>
                    </div>
                  </div>

                  <Badge
                    variant={
                      isAvailable
                        ? "default"
                        : isRequiresBackend
                          ? "outline"
                          : "subtle"
                    }
                    className={
                      isManualOnly ? "text-on-surface shrink-0" : "shrink-0"
                    }
                  >
                    {integration.statusLabel}
                  </Badge>
                </div>

                <p className="text-body-sm text-text-secondary">
                  {integration.description}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <span className="text-label-sm text-text-secondary">
                  {integration.metaLabel}
                </span>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedIntegrationId(integration.id)}
                  >
                    {integration.primaryActionLabel}
                  </Button>

                  {integration.manualFallbackHref &&
                    integration.manualFallbackLabel && (
                      <Link
                        href={integration.manualFallbackHref}
                        className={buttonVariants({
                          variant: "default",
                          size: "sm",
                        })}
                      >
                        {integration.manualFallbackLabel}
                      </Link>
                    )}
                </div>
              </div>
            </article>
          );
        })}
      </section>

      {/* Non-sensitive Import Preferences */}
      <section
        aria-label="Import preferences"
        className="bg-surface border border-border rounded-md p-5 flex flex-col gap-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3 className="font-title text-title-md text-on-surface">
              Import Preferences
            </h3>
            <p className="text-body-sm text-text-secondary">
              Saved locally in your browser. Controls default options on the Add
              Course screen without storing credentials or connection states.
            </p>
          </div>
          {isHydrated && preferences.dismissedNotices.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={restoreNotices}
            >
              Show dismissed notices
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 pt-3 border-t border-border items-start">
          <label className="md:col-span-5 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Preferred import platform
            </span>
            <Select
              value={preferences.preferredImportPlatform}
              disabled={!isHydrated}
              onChange={(event) =>
                setPreferredImportPlatform(event.target.value as CoursePlatform)
              }
              className="w-full"
            >
              <option value="YouTube">YouTube</option>
              <option value="Apna College">Apna College</option>
              <option value="Udemy">Udemy</option>
              <option value="Coursera">Coursera</option>
              <option value="Other">Other</option>
            </Select>
          </label>

          <div className="md:col-span-7 flex flex-col gap-3 md:pt-6">
            <label className="flex items-start gap-2.5 cursor-pointer">
              <Checkbox
                checked={preferences.autoDetectPlatformFromUrl}
                disabled={!isHydrated}
                onCheckedChange={(checked) =>
                  setAutoDetectPlatformFromUrl(checked)
                }
              />
              <span className="flex flex-col">
                <span className="text-label-md text-on-surface">
                  Auto-detect platform as I type a URL
                </span>
                <span className="text-body-sm text-text-secondary">
                  Validates links and identifies official platforms locally on Add
                  Course.
                </span>
              </span>
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <Checkbox
                checked={preferences.showManualFallbackTips}
                disabled={!isHydrated}
                onCheckedChange={(checked) => setShowManualFallbackTips(checked)}
              />
              <span className="flex flex-col">
                <span className="text-label-md text-on-surface">
                  Show manual-entry guidance for restricted platforms
                </span>
                <span className="text-body-sm text-text-secondary">
                  Displays concise capability notes when automatic import is
                  unavailable.
                </span>
              </span>
            </label>
          </div>
        </div>
      </section>

      {selectedIntegration && (
        <IntegrationDetailDialog
          integration={selectedIntegration}
          onClose={() => setSelectedIntegrationId(null)}
        />
      )}
    </div>
  );
}
