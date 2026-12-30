import type { Metadata } from "next";
import { CourseDetailsView } from "@/components/courses/course-details-view";
import { getSeedCourseById } from "@/data/mock/courses";

interface CourseDetailsPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: CourseDetailsPageProps): Promise<Metadata> {
  const { id } = await params;
  const course = getSeedCourseById(id);
  return {
    title: course ? course.title : "Course Details",
  };
}

export default async function CourseDetailsPage({
  params,
}: CourseDetailsPageProps) {
  const { id } = await params;
  return <CourseDetailsView courseId={id} />;
}
