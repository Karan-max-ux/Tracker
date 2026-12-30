import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, BookX } from "lucide-react";
import { CourseDetailsView } from "@/components/courses/course-details-view";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getCourseDetailById } from "@/data/mock/course-details";
import { getCourseById } from "@/data/mock/courses";

interface CourseDetailsPageProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: CourseDetailsPageProps): Promise<Metadata> {
  const { id } = await params;
  const course = getCourseById(id);
  return {
    title: course ? course.title : "Course Not Found",
  };
}

export default async function CourseDetailsPage({
  params,
}: CourseDetailsPageProps) {
  const { id } = await params;
  const course = getCourseById(id);
  const detail = getCourseDetailById(id);

  if (!course || !detail) {
    return (
      <Card className="p-12 items-center text-center gap-3">
        <div className="w-10 h-10 rounded-full bg-surface-subtle border border-border flex items-center justify-center">
          <BookX
            className="w-5 h-5 text-secondary stroke-[1.75]"
            aria-hidden="true"
          />
        </div>
        <h2 className="font-headline text-headline-md text-on-surface">
          Course not found
        </h2>
        <p className="text-body-md text-text-secondary max-w-md">
          No mock course matches the identifier{" "}
          <span className="font-mono text-mono-sm text-on-surface">{id}</span>.
        </p>
        <Link
          href="/courses"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          <span>Back to My Courses</span>
        </Link>
      </Card>
    );
  }

  return <CourseDetailsView course={course} detail={detail} />;
}
