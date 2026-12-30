import { BookOpen, Calendar, Clock, TrendingUp } from "lucide-react";
import type { DashboardStat } from "@/types";

const STAT_ICON_MAP: Record<
  DashboardStat["icon"],
  React.ComponentType<{ className?: string }>
> = {
  "book-open": BookOpen,
  "trending-up": TrendingUp,
  clock: Clock,
  calendar: Calendar,
};

interface StatCardProps {
  stat: DashboardStat;
}

export function StatCard({ stat }: StatCardProps) {
  const Icon = STAT_ICON_MAP[stat.icon];

  return (
    <article className="bg-surface border border-border rounded-md p-5 flex flex-col gap-3">
      <header className="flex items-center justify-between gap-2">
        <h3 className="text-label-md text-text-secondary">{stat.label}</h3>
        <Icon
          className="w-4 h-4 text-text-secondary stroke-[1.75] shrink-0"
          aria-hidden="true"
        />
      </header>
      <div className="flex flex-col gap-0.5">
        <p className="font-headline text-headline-lg text-on-surface tabular-nums">
          {stat.value}
        </p>
        <p className="text-body-sm text-text-secondary">{stat.description}</p>
      </div>
    </article>
  );
}
