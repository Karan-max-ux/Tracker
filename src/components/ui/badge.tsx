import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center whitespace-nowrap font-medium tabular-nums shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-on-primary rounded-sm px-2 py-0.5 text-label-sm",
        subtle:
          "bg-surface-subtle border border-border text-secondary rounded-sm px-2 py-0.5 text-label-sm",
        pill:
          "bg-surface-subtle border border-border text-secondary rounded-full px-2 py-0.5 text-label-sm",
        outline:
          "bg-surface border border-border text-text-secondary rounded-sm px-2 py-0.5 text-label-sm",
      },
    },
    defaultVariants: {
      variant: "subtle",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}
