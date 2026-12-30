"use client";

import { SidebarContent } from "./sidebar";
import { cn } from "@/lib/utils";

interface MobileDrawerProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileDrawer({ isOpen, onClose }: MobileDrawerProps) {
  return (
    <>
      <div
        aria-hidden="true"
        onClick={onClose}
        className={cn(
          "fixed inset-0 bg-primary/20 z-40 lg:hidden transition-opacity duration-[200ms]",
          isOpen
            ? "opacity-100 pointer-events-auto"
            : "opacity-0 pointer-events-none",
        )}
      />
      <aside
        id="mobile-navigation-drawer"
        aria-label="Mobile navigation"
        aria-hidden={!isOpen}
        className={cn(
          "fixed inset-y-0 left-0 z-50 w-64 bg-surface border-r border-border lg:hidden overflow-y-auto transform transition-transform duration-[200ms] ease-[cubic-bezier(0.2,0,0,1)]",
          isOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <SidebarContent
          showCloseButton
          onClose={onClose}
          onNavigate={onClose}
        />
      </aside>
    </>
  );
}
