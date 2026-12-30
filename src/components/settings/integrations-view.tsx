import Link from "next/link";
import { BookMarked, Globe, GraduationCap, PlaySquare } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import type { PlatformIntegration } from "@/types";

const INTEGRATION_ICON_MAP: Record<
  PlatformIntegration["icon"],
  React.ComponentType<{ className?: string }>
> = {
  "play-square": PlaySquare,
  "graduation-cap": GraduationCap,
  "book-marked": BookMarked,
  globe: Globe,
};

interface IntegrationsViewProps {
  integrations: PlatformIntegration[];
}

export function IntegrationsView({ integrations }: IntegrationsViewProps) {
  return (
    <div className="max-w-[1000px] w-full mx-auto flex flex-col gap-6">
      <PageHeader
        title="Integrations"
        description="Connect supported learning platforms or use manual import for external courses."
      />

      <section
        aria-label="Platform integrations"
        className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch"
      >
        {integrations.map((integration) => {
          const Icon = INTEGRATION_ICON_MAP[integration.icon];
          const isConnected = integration.status === "Connected";
          const isUnsupported = integration.status === "Unsupported";
          const isManualAvailable =
            integration.status === "Manual import available";

          return (
            <article
              key={integration.id}
              className="bg-surface border border-border rounded-md p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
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
                      isConnected
                        ? "default"
                        : isUnsupported
                          ? "outline"
                          : "subtle"
                    }
                    className={isManualAvailable ? "text-on-surface" : undefined}
                  >
                    {integration.status}
                  </Badge>
                </div>

                <p className="text-body-sm text-text-secondary">
                  {integration.description}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 pt-3 border-t border-border">
                <span className="text-label-sm text-text-secondary">
                  {integration.metaLabel}
                </span>

                {integration.actionHref ? (
                  <Link
                    href={integration.actionHref}
                    className={buttonVariants({
                      variant: integration.actionVariant,
                      size: "sm",
                    })}
                  >
                    {integration.actionLabel}
                  </Link>
                ) : (
                  <Button
                    type="button"
                    variant={integration.actionVariant}
                    size="sm"
                  >
                    {integration.actionLabel}
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}
