"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export interface CheckboxProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  onCheckedChange?: (checked: boolean) => void;
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, checked, onChange, onCheckedChange, ...props }, ref) => (
    <span className="relative inline-flex items-center justify-center shrink-0">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={(event) => {
          onChange?.(event);
          onCheckedChange?.(event.target.checked);
        }}
        className={cn(
          "peer appearance-none w-4 h-4 rounded-sm border border-border-strong bg-surface checked:bg-primary checked:border-primary transition-colors duration-[120ms] ease-out cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-1",
          className,
        )}
        {...props}
      />
      <Check
        aria-hidden="true"
        className="w-3 h-3 text-on-primary stroke-[2.5] pointer-events-none absolute opacity-0 peer-checked:opacity-100 transition-opacity duration-[120ms]"
      />
    </span>
  ),
);
Checkbox.displayName = "Checkbox";

export { Checkbox };
