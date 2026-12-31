import type { NavGroup } from "@/types";

export const NAV_GROUPS: NavGroup[] = [
  {
    title: "Workspace",
    items: [
      { label: "Dashboard", href: "/dashboard", icon: "layout-dashboard" },
      { label: "My Courses", href: "/courses", icon: "book-open" },
      { label: "Calendar", href: "/calendar", icon: "calendar" },
      { label: "Tasks", href: "/tasks", icon: "check-square" },
      { label: "Analytics", href: "/analytics", icon: "bar-chart-2" },
      { label: "AI Assistant", href: "/assistant", icon: "sparkles" },
    ],
  },
  {
    title: "Preferences",
    items: [
      {
        label: "Availability",
        href: "/settings/availability",
        icon: "clock",
      },
      {
        label: "Preferences",
        href: "/settings/preferences",
        icon: "sliders",
      },
      {
        label: "Integrations",
        href: "/settings/integrations",
        icon: "plug",
      },
      {
        label: "Data Transfer",
        href: "/settings/data",
        icon: "database",
      },
    ],
  },
];

export interface RouteMeta {
  title: string;
  breadcrumbs?: Array<{ label: string; href?: string }>;
  showSearch?: boolean;
}

export const ROUTE_META: Record<string, RouteMeta> = {
  "/dashboard": { title: "Dashboard", showSearch: true },
  "/courses": { title: "My Courses", showSearch: true },
  "/courses/new": {
    title: "Add Course",
    breadcrumbs: [{ label: "My Courses", href: "/courses" }],
  },
  "/calendar": { title: "Calendar" },
  "/tasks": { title: "Tasks" },
  "/analytics": { title: "Analytics" },
  "/assistant": { title: "AI Assistant" },
  "/settings/availability": { title: "Study Availability" },
  "/settings/preferences": { title: "Preferences" },
  "/settings/integrations": { title: "Integrations" },
  "/settings/data": { title: "Data Transfer" },
};
