import type { Metadata } from "next";
import { TasksView } from "@/components/tasks/tasks-view";
import { MOCK_TASKS_LIST } from "@/data/mock/tasks";

export const metadata: Metadata = {
  title: "Tasks",
};

export default function TasksPage() {
  return <TasksView tasks={MOCK_TASKS_LIST} />;
}
