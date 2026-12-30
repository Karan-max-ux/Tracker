import * as React from "react";
import { cn } from "@/lib/utils";

export interface ProgressProps extends React.HTMLAttributes<HTMLDivElement> {
  value: number;
  label?: string;
}

export function Progress({
  value,
  label,
  className,
  ...props
}: ProgressProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)));

  return (
    <div
      role="progressbar"
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className={cn(
        "w-full h-1.5 bg-surface-muted rounded-full overflow-hidden",
        className,
      )}
      {...props}
    >
      <div
        className="h-full bg-primary rounded-full transition-all duration-[120ms] ease-out"
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
