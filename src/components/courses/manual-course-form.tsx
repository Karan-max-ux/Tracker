"use client";

import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, Plus, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCourses } from "@/hooks/use-courses";
import { usePreferences } from "@/hooks/use-preferences";
import { isValidCourseUrl } from "@/lib/course-service";
import { getDefaultTargetDate } from "@/lib/date";
import { mapDefaultCoursePriority } from "@/lib/preferences-service";
import type { CoursePlatform, LessonType, PriorityLevel } from "@/types";

interface DraftLesson {
  id: string;
  title: string;
  duration: string;
  type: LessonType;
  sourceUrl: string;
}

interface DraftModule {
  id: string;
  title: string;
  lessons: DraftLesson[];
}

interface FormErrors {
  title?: string;
  description?: string;
  courseUrl?: string;
  estimatedHours?: string;
}

let draftCounter = 0;
function nextDraftId(prefix: string) {
  draftCounter += 1;
  return `${prefix}-${draftCounter}`;
}

export interface ManualCourseHandoff {
  version: number;
  courseUrl: string;
  platform: CoursePlatform;
  suggestedTitle?: string;
}

const subscribeNoop = () => () => {};

interface ManualCourseFormProps {
  handoff?: ManualCourseHandoff | null;
}

export function ManualCourseForm({ handoff }: ManualCourseFormProps) {
  const router = useRouter();
  const { createCourse } = useCourses();
  const { preferences } = usePreferences();
  const defaultPriority = mapDefaultCoursePriority(
    preferences.defaultCoursePriority,
  );
  const defaultTargetDate = useSyncExternalStore(
    subscribeNoop,
    () => getDefaultTargetDate(),
    () => "",
  );

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [platform, setPlatform] = useState<CoursePlatform>(
    handoff?.platform ?? "YouTube",
  );
  const [category, setCategory] = useState("");
  const [instructor, setInstructor] = useState("");
  const [estimatedHours, setEstimatedHours] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [priorityOverride, setPriorityOverride] =
    useState<PriorityLevel | null>(null);
  const priority = priorityOverride ?? defaultPriority;
  const [courseUrl, setCourseUrl] = useState(handoff?.courseUrl ?? "");
  const [modules, setModules] = useState<DraftModule[]>([]);
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitMessage, setSubmitMessage] = useState<string | null>(null);
  const [handoffNotice, setHandoffNotice] = useState<string | null>(null);
  const [appliedHandoffVersion, setAppliedHandoffVersion] = useState<number>(
    handoff?.version ?? 0,
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  // React's recommended pattern for adjusting state on a new handoff prop version
  // without cascading useEffect renders or resetting other form fields.
  if (handoff && handoff.version !== appliedHandoffVersion) {
    setAppliedHandoffVersion(handoff.version);
    setPlatform(handoff.platform);
    if (handoff.suggestedTitle && !title.trim()) {
      setTitle(handoff.suggestedTitle);
      if (errors.title) {
        setErrors((prev) => ({ ...prev, title: undefined }));
      }
    }
    if (handoff.courseUrl) {
      setCourseUrl(handoff.courseUrl);
      if (errors.courseUrl) {
        setErrors((prev) => ({ ...prev, courseUrl: undefined }));
      }
      setHandoffNotice(
        `Prefilled ${handoff.platform} URL${handoff.suggestedTitle && !title.trim() ? ` and title "${handoff.suggestedTitle}"` : ""} from URL detection. Complete the course details below.`,
      );
    }
  }

  function addModule() {
    setModules((prev) => [
      ...prev,
      {
        id: nextDraftId("draft-mod"),
        title: `Module ${prev.length + 1}`,
        lessons: [],
      },
    ]);
  }

  function removeModule(moduleId: string) {
    setModules((prev) => prev.filter((mod) => mod.id !== moduleId));
  }

  function updateModuleTitle(moduleId: string, value: string) {
    setModules((prev) =>
      prev.map((mod) => (mod.id === moduleId ? { ...mod, title: value } : mod)),
    );
  }

  function addLesson(moduleId: string) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? {
              ...mod,
              lessons: [
                ...mod.lessons,
                {
                  id: nextDraftId("draft-les"),
                  title: "",
                  duration: "",
                  type: "Video",
                  sourceUrl: "",
                },
              ],
            }
          : mod,
      ),
    );
  }

  function removeLesson(moduleId: string, lessonId: string) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? {
              ...mod,
              lessons: mod.lessons.filter((lesson) => lesson.id !== lessonId),
            }
          : mod,
      ),
    );
  }

  function updateLesson(
    moduleId: string,
    lessonId: string,
    patch: Partial<DraftLesson>,
  ) {
    setModules((prev) =>
      prev.map((mod) =>
        mod.id === moduleId
          ? {
              ...mod,
              lessons: mod.lessons.map((lesson) =>
                lesson.id === lessonId ? { ...lesson, ...patch } : lesson,
              ),
            }
          : mod,
      ),
    );
  }

  function validate(): boolean {
    const nextErrors: FormErrors = {};

    if (!title.trim()) {
      nextErrors.title = "Course name is required.";
    }
    if (!description.trim()) {
      nextErrors.description = "Description is required.";
    }
    if (courseUrl.trim() && !isValidCourseUrl(courseUrl)) {
      nextErrors.courseUrl = "Enter a valid http:// or https:// URL.";
    }
    if (estimatedHours.trim()) {
      const parsedHours = Number(estimatedHours);
      if (Number.isNaN(parsedHours) || parsedHours < 0) {
        nextErrors.estimatedHours = "Duration must be 0 or greater.";
      }
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitMessage(null);

    if (!validate()) return;

    setIsSubmitting(true);

    const parsedHours = estimatedHours.trim() ? Number(estimatedHours) : 0;

    try {
      const created = await createCourse({
      title,
      description,
      platform,
      category,
      instructor,
      courseUrl,
      estimatedHours: parsedHours,
      targetDate: targetDate || defaultTargetDate || getDefaultTargetDate(),
      priority,
      modules: modules
        .filter((mod) => mod.title.trim() !== "")
        .map((mod) => ({
          title: mod.title.trim(),
          lessons: mod.lessons
            .filter((lesson) => lesson.title.trim() !== "")
            .map((lesson) => {
              const rawDuration = lesson.duration.trim();
              const parsedDuration = rawDuration ? Number(rawDuration) : NaN;
              const durationKnown =
                Number.isFinite(parsedDuration) && parsedDuration > 0;
              const trimmedSourceUrl = lesson.sourceUrl.trim();
              return {
                title: lesson.title.trim(),
                duration: durationKnown
                  ? Math.max(1, Math.round(parsedDuration))
                  : 0,
                durationKnown,
                type: lesson.type,
                sourceUrl:
                  trimmedSourceUrl && isValidCourseUrl(trimmedSourceUrl)
                    ? trimmedSourceUrl
                    : undefined,
              };
            }),
        })),
    });

      setSubmitMessage(`Course "${created.title}" created. Redirecting...`);
      router.push(`/courses/${created.id}`);
    } catch (error) {
      setSubmitMessage(
        error instanceof Error
          ? error.message
          : "Failed to save course. Please try again.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <section className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h3 className="font-title text-title-md text-on-surface">
          Create Course Manually
        </h3>
        <p className="text-body-sm text-text-secondary">
          Enter your course details and optional curriculum structure. Saved
          locally in your browser.
        </p>
      </div>

      {handoffNotice && !submitMessage && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface-subtle border border-border flex items-center gap-2 text-body-sm text-on-surface"
        >
          <CheckCircle2
            className="w-4 h-4 shrink-0 stroke-[1.75]"
            aria-hidden="true"
          />
          <span>{handoffNotice}</span>
        </div>
      )}

      {submitMessage && (
        <div
          role="status"
          className="p-3.5 rounded bg-surface-subtle border border-border flex items-center gap-2 text-body-sm text-on-surface"
        >
          <CheckCircle2
            className="w-4 h-4 shrink-0 stroke-[1.75]"
            aria-hidden="true"
          />
          <span>{submitMessage}</span>
        </div>
      )}

      <form
        noValidate
        onSubmit={handleSubmit}
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
      >
        <label className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Course name <span aria-hidden="true">*</span>
          </span>
          <Input
            type="text"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
            }}
            placeholder="e.g. Distributed Systems Engineering"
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

        <label className="md:col-span-2 flex flex-col gap-1.5">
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
            placeholder="Brief summary of what this course covers..."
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
            onChange={(event) => setPlatform(event.target.value as CoursePlatform)}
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
          <span className="text-label-md text-on-surface">Category</span>
          <Input
            type="text"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            placeholder="e.g. Computer Science"
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Instructor</span>
          <Input
            type="text"
            value={instructor}
            onChange={(event) => setInstructor(event.target.value)}
            placeholder="Instructor name (optional)"
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Total estimated duration (hours)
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
            placeholder="24 (auto-calculated if lessons added)"
            aria-invalid={Boolean(errors.estimatedHours)}
            className="bg-surface py-2 text-body-md tabular-nums"
          />
          {errors.estimatedHours && (
            <span className="inline-flex items-center gap-1 text-label-sm text-on-surface">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {errors.estimatedHours}
            </span>
          )}
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Target completion date
          </span>
          <Input
            type="date"
            value={targetDate || defaultTargetDate}
            onChange={(event) => setTargetDate(event.target.value)}
            className="bg-surface py-2 text-body-md tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Priority</span>
          <Select
            value={priority}
            onChange={(event) =>
              setPriorityOverride(event.target.value as PriorityLevel)
            }
            className="w-full"
          >
            <option value="Medium">Medium</option>
            <option value="High">High</option>
            <option value="Low">Low</option>
          </Select>
        </label>

        <label className="md:col-span-2 flex flex-col gap-1.5">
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

        {/* Optional Curriculum Builder */}
        <div className="md:col-span-2 pt-4 border-t border-border flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col">
              <span className="text-label-md text-on-surface">
                Modules &amp; Lessons (optional)
              </span>
              <span className="text-body-sm text-text-secondary">
                Add modules now or build your curriculum later on the Course
                Details page.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addModule}
            >
              <Plus className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
              <span>Add Module</span>
            </Button>
          </div>

          {modules.length > 0 && (
            <div className="flex flex-col gap-3">
              {modules.map((mod, modIndex) => (
                <div
                  key={mod.id}
                  className="border border-border rounded-md p-4 bg-surface-subtle/40 flex flex-col gap-3"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      type="text"
                      value={mod.title}
                      onChange={(event) =>
                        updateModuleTitle(mod.id, event.target.value)
                      }
                      placeholder={`Module ${modIndex + 1} title`}
                      aria-label={`Module ${modIndex + 1} title`}
                      className="bg-surface py-1.5 text-body-md"
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove ${mod.title}`}
                      onClick={() => removeModule(mod.id)}
                    >
                      <Trash2
                        className="w-4 h-4 stroke-[1.75]"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>

                  {mod.lessons.length > 0 && (
                    <div className="flex flex-col gap-2 pl-2 border-l border-border">
                      {mod.lessons.map((lesson, lessonIndex) => (
                        <div
                          key={lesson.id}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <Input
                            type="text"
                            value={lesson.title}
                            onChange={(event) =>
                              updateLesson(mod.id, lesson.id, {
                                title: event.target.value,
                              })
                            }
                            placeholder={`Lesson ${lessonIndex + 1} title`}
                            aria-label={`Lesson ${lessonIndex + 1} title`}
                            className="sm:col-span-6 bg-surface py-1.5"
                          />
                          <Input
                            type="number"
                            min={1}
                            value={lesson.duration}
                            onChange={(event) =>
                              updateLesson(mod.id, lesson.id, {
                                duration: event.target.value,
                              })
                            }
                            placeholder="min (opt)"
                            aria-label={`Lesson ${lessonIndex + 1} duration in minutes (optional)`}
                            className="sm:col-span-2 bg-surface py-1.5 tabular-nums"
                          />
                          <Select
                            value={lesson.type}
                            onChange={(event) =>
                              updateLesson(mod.id, lesson.id, {
                                type: event.target.value as LessonType,
                              })
                            }
                            aria-label={`Lesson ${lessonIndex + 1} type`}
                            className="sm:col-span-3 py-1.5 text-body-sm"
                          >
                            <option value="Video">Video</option>
                            <option value="Exercise">Exercise</option>
                            <option value="Project">Project</option>
                            <option value="Reading">Reading</option>
                          </Select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove lesson ${lessonIndex + 1}`}
                            onClick={() => removeLesson(mod.id, lesson.id)}
                            className="justify-self-start sm:justify-self-center"
                          >
                            <Trash2
                              className="w-3.5 h-3.5 stroke-[1.75]"
                              aria-hidden="true"
                            />
                          </Button>
                          <Input
                            type="url"
                            value={lesson.sourceUrl}
                            onChange={(event) =>
                              updateLesson(mod.id, lesson.id, {
                                sourceUrl: event.target.value,
                              })
                            }
                            placeholder="Lesson source URL (optional, https://...)"
                            aria-label={`Lesson ${lessonIndex + 1} source URL (optional)`}
                            className="sm:col-span-11 bg-surface py-1.5 text-body-sm"
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => addLesson(mod.id)}
                    >
                      <Plus
                        className="w-3.5 h-3.5 stroke-[1.75]"
                        aria-hidden="true"
                      />
                      <span>Add Lesson</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="md:col-span-2 flex items-center justify-end gap-3 pt-3 border-t border-border">
          <Link
            href="/courses"
            className={buttonVariants({ variant: "outline" })}
          >
            Cancel
          </Link>
          <Button type="submit" variant="default" disabled={isSubmitting}>
            {isSubmitting ? "Creating..." : "Create Course"}
          </Button>
        </div>
      </form>
    </section>
  );
}
