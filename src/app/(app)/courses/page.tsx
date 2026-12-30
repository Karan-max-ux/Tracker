import type { Metadata } from "next";
import { CoursesView } from "@/components/courses/courses-view";
import { COURSE_SUMMARY_STATS, MOCK_COURSES } from "@/data/mock/courses";

export const metadata: Metadata = {
  title: "My Courses",
};

export default function CoursesPage() {
  return (
    <CoursesView
      courses={MOCK_COURSES}
      summaryStats={COURSE_SUMMARY_STATS}
    />
  );
}
