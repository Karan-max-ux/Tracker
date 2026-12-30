import type { Metadata } from "next";
import { AddCourseView } from "@/components/courses/add-course-view";

export const metadata: Metadata = {
  title: "Add Course",
};

export default function NewCoursePage() {
  return <AddCourseView />;
}
