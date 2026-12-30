import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { getCourseLessonCounts } from "@/lib/course-service";
import type { CourseRecord } from "@/types/course";

interface CourseProgressCardProps {
  courses: CourseRecord[];
}

export function CourseProgressCard({ courses }: CourseProgressCardProps) {
  return (
    <Card className="lg:col-span-7">
      <CardHeader>
        <CardTitle>Course Progress</CardTitle>
        <Link
          href="/courses"
          className="text-label-md text-text-secondary hover:text-on-surface inline-flex items-center gap-1 transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
        >
          <span>View All Courses</span>
          <ArrowRight className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
        </Link>
      </CardHeader>

      {courses.length > 0 ? (
        <div className="flex flex-col gap-4">
          {courses.map((course) => {
            const counts = getCourseLessonCounts(course);

            return (
              <Link
                key={course.id}
                href={`/courses/${course.id}`}
                className="flex flex-col gap-2 p-3 rounded border border-border hover:border-border-strong transition-colors duration-[120ms] ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-col min-w-0">
                    <span className="text-label-lg text-on-surface truncate">
                      {course.shortTitle}
                    </span>
                    <span className="text-body-sm text-text-secondary truncate">
                      {course.category} · {counts.completedLessons} /{" "}
                      {counts.totalLessons} lessons
                    </span>
                  </div>
                  <span className="text-label-lg text-on-surface tabular-nums shrink-0">
                    {course.progress}%
                  </span>
                </div>
                <Progress
                  value={course.progress}
                  label={`${course.shortTitle} progress: ${course.progress}%`}
                />
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="p-6 rounded bg-surface-subtle border border-border text-center">
          <p className="text-body-sm text-text-secondary">
            No active courses yet. Start a lesson or add a course to track your
            progress here.
          </p>
        </div>
      )}
    </Card>
  );
}
