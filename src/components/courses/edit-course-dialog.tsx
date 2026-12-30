"use client";

import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  getCourseLessonCounts,
  isValidCourseUrl,
  minutesToHours,
} from "@/lib/course-service";
import type { CoursePlatform } from "@/types";
import type { CourseRecord, UpdateCourseInput } from "@/types/course";

interface EditCourseDialogProps {
  course: CourseRecord;
  onSave: (patch: UpdateCourseInput) => void;
  onClose: () => void;
}

interface EditFormErrors {
  title?: string;
  description?: string;
  courseUrl?: string;
  estimatedHours?: string;
}

export function EditCourseDialog({
  course,
  onSave,
  onClose,
}: EditCourseDialogProps) {
  const lessonCounts = getCourseLessonCounts(course);
  const hasLessons = lessonCounts.totalLessons > 0;
  const currentHours = minutesToHours(course.totalDuration);

  const [title, setTitle] = useState(course.title);
  const [description, setDescription] = useState(course.description);
  const [platform, setPlatform] = useState<CoursePlatform>(course.platform);
  const [courseUrl, setCourseUrl] = useState(course.courseUrl);
  const [instructor, setInstructor] = useState(course.instructor);
  const [estimatedHours, setEstimatedHours] = useState(
    currentHours > 0 ? String(currentHours) : "",
  );
  const [errors, setErrors] = useState<EditFormErrors>({});

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  function validate(): boolean {
    const nextErrors: EditFormErrors = {};

    if (!title.trim()) {
      nextErrors.title = "Course title is required.";
    }
    if (!description.trim()) {
      nextErrors.description = "Description is required.";
    }
    if (courseUrl.trim() && !isValidCourseUrl(courseUrl)) {
      nextErrors.courseUrl = "Enter a valid http:// or https:// URL.";
    }
    if (!hasLessons && estimatedHours.trim()) {
      const parsed = Number(estimatedHours);
      if (Number.isNaN(parsed) || parsed < 0) {
        nextErrors.estimatedHours = "Estimated duration must be 0 or greater.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;

    const patch: UpdateCourseInput = {
      title,
      description,
      platform,
      courseUrl,
      instructor,
    };

    if (!hasLessons) {
      const parsedHours = estimatedHours.trim() ? Number(estimatedHours) : 0;
      patch.totalDuration = Math.round(parsedHours * 60);
    }

    onSave(patch);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-course-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
    >
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-primary/25"
      />

      <div className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h3
              id="edit-course-title"
              className="font-title text-title-md text-on-surface"
            >
              Edit Course
            </h3>
            <p className="text-body-sm text-text-secondary">
              Modules, lessons, completion states, and progress will be
              preserved.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit dialog"
            className="p-1 rounded text-text-secondary hover:text-on-surface hover:bg-surface-subtle transition-colors duration-[120ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-pointer"
          >
            <X className="w-4 h-4 stroke-[1.75]" aria-hidden="true" />
          </button>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="grid grid-cols-1 sm:grid-cols-2 gap-4"
        >
          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Course title <span aria-hidden="true">*</span>
            </span>
            <Input
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                if (errors.title) {
                  setErrors((prev) => ({ ...prev, title: undefined }));
                }
              }}
              aria-invalid={Boolean(errors.title)}
              className="bg-surface py-2 text-body-md"
            />
            {errors.title && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.title}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Description <span aria-hidden="true">*</span>
            </span>
            <Textarea
              rows={3}
              value={description}
              onChange={(event) => {
                setDescription(event.target.value);
                if (errors.description) {
                  setErrors((prev) => ({ ...prev, description: undefined }));
                }
              }}
              aria-invalid={Boolean(errors.description)}
            />
            {errors.description && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.description}
              </span>
            )}
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Platform</span>
            <Select
              value={platform}
              onChange={(event) =>
                setPlatform(event.target.value as CoursePlatform)
              }
              className="w-full"
            >
              <option value="YouTube">YouTube</option>
              <option value="Apna College">Apna College</option>
              <option value="Udemy">Udemy</option>
              <option value="Coursera">Coursera</option>
              <option value="Other">Other</option>
            </Select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">Instructor</span>
            <Input
              type="text"
              value={instructor}
              onChange={(event) => setInstructor(event.target.value)}
              placeholder="Instructor name"
              className="bg-surface py-2 text-body-md"
            />
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Course URL (optional)
            </span>
            <Input
              type="url"
              value={courseUrl}
              onChange={(event) => {
                setCourseUrl(event.target.value);
                if (errors.courseUrl) {
                  setErrors((prev) => ({ ...prev, courseUrl: undefined }));
                }
              }}
              placeholder="https://..."
              aria-invalid={Boolean(errors.courseUrl)}
              className="bg-surface py-2 text-body-md"
            />
            {errors.courseUrl && (
              <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {errors.courseUrl}
              </span>
            )}
          </label>

          <label className="sm:col-span-2 flex flex-col gap-1.5">
            <span className="text-label-md text-on-surface">
              Estimated duration (hours)
            </span>
            <Input
              type="number"
              min={0}
              step="0.5"
              value={estimatedHours}
              onChange={(event) => {
                setEstimatedHours(event.target.value);
                if (errors.estimatedHours) {
                  setErrors((prev) => ({ ...prev, estimatedHours: undefined }));
                }
              }}
              disabled={hasLessons}
              placeholder="0"
              aria-invalid={Boolean(errors.estimatedHours)}
              className="bg-surface py-2 text-body-md tabular-nums"
            />
            {hasLessons ? (
              <span className="text-label-sm text-text-secondary tabular-nums">
                Auto-calculated from {lessonCounts.totalLessons} lessons (
                {currentHours.toFixed(1)}h total). Edit lesson durations to
                adjust.
              </span>
            ) : (
              errors.estimatedHours && (
                <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
                  <AlertCircle
                    className="w-3.5 h-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  {errors.estimatedHours}
                </span>
              )
            )}
          </label>

          <div className="sm:col-span-2 flex items-center justify-end gap-2.5 pt-3 border-t border-border">
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="default">
              Save Changes
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
