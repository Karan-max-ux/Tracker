import type { Metadata } from "next";
import { AddCourseView } from "@/components/courses/add-course-view";
import type { CoursePlatform } from "@/types";

export const metadata: Metadata = {
  title: "Add Course",
};

const VALID_MODES = new Set(["url", "upload", "syllabus", "manual"]);
const VALID_PLATFORMS = new Set<CoursePlatform>([
  "YouTube",
  "Apna College",
  "Udemy",
  "Coursera",
  "Other",
]);

export default async function NewCoursePage({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[]; platform?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawMode = typeof params.mode === "string" ? params.mode : undefined;
  const rawPlatform =
    typeof params.platform === "string" ? params.platform : undefined;

  const initialMode =
    rawMode && VALID_MODES.has(rawMode)
      ? (rawMode as "url" | "upload" | "syllabus" | "manual")
      : undefined;
  const initialPlatform =
    rawPlatform && VALID_PLATFORMS.has(rawPlatform as CoursePlatform)
      ? (rawPlatform as CoursePlatform)
      : undefined;

  return (
    <AddCourseView
      initialMode={initialMode}
      initialPlatform={initialPlatform}
    />
  );
}
