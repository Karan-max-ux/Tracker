import type { TaskRecord } from "@/types/task";

export const TODAY_ISO_DATE = "2026-12-30";

export const INITIAL_TASKS: TaskRecord[] = [
  {
    id: "task-react-state-props",
    title: "React — State and Props",
    description:
      "Review component composition, unidirectional data flow, and lifting state up.",
    status: "Completed",
    priority: "Medium",
    dueDate: TODAY_ISO_DATE,
    courseId: "react-complete-guide",
    durationMinutes: 45,
    createdAt: "2026-12-28T08:00:00.000Z",
    updatedAt: "2026-12-30T08:45:00.000Z",
    completedAt: "2026-12-30T08:45:00.000Z",
  },
  {
    id: "task-nextjs-app-router",
    title: "Next.js — App Router",
    description:
      "Complete nested layouts, loading states, and server/client boundary exercises.",
    status: "Pending",
    priority: "Medium",
    dueDate: TODAY_ISO_DATE,
    courseId: "nextjs-app-router",
    durationMinutes: 60,
    createdAt: "2026-12-28T09:00:00.000Z",
    updatedAt: "2026-12-28T09:00:00.000Z",
  },
  {
    id: "task-dynamic-programming",
    title: "Dynamic Programming",
    description:
      "Work through memoization and bottom-up tabulation practice problems.",
    status: "In Progress",
    priority: "High",
    dueDate: TODAY_ISO_DATE,
    courseId: "data-structures-algorithms",
    durationMinutes: 45,
    createdAt: "2026-12-27T14:00:00.000Z",
    updatedAt: "2026-12-30T09:15:00.000Z",
  },
  {
    id: "task-intro-cicd",
    title: "Introduction to CI/CD",
    description:
      "Watch automated testing and build pipeline overview lesson.",
    status: "Pending",
    priority: "Low",
    dueDate: TODAY_ISO_DATE,
    courseId: "devops-cicd-foundations",
    durationMinutes: 30,
    createdAt: "2026-12-29T10:00:00.000Z",
    updatedAt: "2026-12-29T10:00:00.000Z",
  },
  {
    id: "task-server-actions",
    title: "Server Actions & Mutations",
    description: "Practice form mutations and cache revalidation in Next.js.",
    status: "Pending",
    priority: "Medium",
    dueDate: "2026-12-31",
    courseId: "nextjs-app-router",
    durationMinutes: 60,
    createdAt: "2026-12-29T11:00:00.000Z",
    updatedAt: "2026-12-29T11:00:00.000Z",
  },
  {
    id: "task-graph-traversal",
    title: "Graph Traversal — BFS & DFS",
    description: "Catch up on missed Tuesday graph traversal lecture and notes.",
    status: "Pending",
    priority: "High",
    dueDate: "2026-12-29",
    courseId: "data-structures-algorithms",
    durationMinutes: 45,
    createdAt: "2026-12-26T09:00:00.000Z",
    updatedAt: "2026-12-26T09:00:00.000Z",
  },
];
