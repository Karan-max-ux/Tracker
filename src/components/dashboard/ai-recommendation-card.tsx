import Link from "next/link";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { CardFooter } from "@/components/ui/card";
import type { AiRecommendation } from "@/types";

interface AiRecommendationCardProps {
  recommendation: AiRecommendation;
}

export function AiRecommendationCard({
  recommendation,
}: AiRecommendationCardProps) {
  return (
    <article className="bg-surface border border-border rounded-md p-5 flex flex-col gap-4">
      <header className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded bg-surface-subtle border border-border flex items-center justify-center shrink-0">
            <Sparkles
              className="w-4 h-4 text-on-surface stroke-[1.75]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col">
            <h3 className="font-title text-title-md text-on-surface">
              {recommendation.title}
            </h3>
            <span className="text-label-sm text-text-secondary">
              {recommendation.subtitle}
            </span>
          </div>
        </div>
      </header>

      <p className="text-body-md text-text-secondary text-pretty">
        {recommendation.message}
      </p>

      <CardFooter>
        <Link
          href={recommendation.ctaHref}
          className={buttonVariants({
            variant: "default",
            className: "px-3.5 py-2",
          })}
        >
          <span>{recommendation.ctaLabel}</span>
        </Link>
      </CardFooter>
    </article>
  );
}
