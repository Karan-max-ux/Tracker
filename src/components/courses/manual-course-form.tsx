import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

export function ManualCourseForm() {
  return (
    <section className="bg-surface border border-border rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h3 className="font-title text-title-md text-on-surface">
          Create Course Manually
        </h3>
        <p className="text-body-sm text-text-secondary">
          Enter your course details and estimated duration so CourseTrack can
          schedule your daily sessions.
        </p>
      </div>

      <form
        className="grid grid-cols-1 md:grid-cols-2 gap-4"
        onSubmit={(event) => event.preventDefault()}
      >
        <label className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Course name</span>
          <Input
            type="text"
            placeholder="e.g. Distributed Systems Engineering"
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="md:col-span-2 flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Description</span>
          <Textarea
            rows={3}
            placeholder="Brief summary of what this course covers..."
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Platform</span>
          <Select defaultValue="YouTube" className="w-full">
            <option value="YouTube">YouTube</option>
            <option value="Udemy">Udemy</option>
            <option value="Coursera">Coursera</option>
            <option value="Other">Other</option>
          </Select>
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Category</span>
          <Input
            type="text"
            placeholder="e.g. Computer Science"
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Instructor</span>
          <Input
            type="text"
            placeholder="Instructor name"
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
            placeholder="24"
            className="bg-surface py-2 text-body-md tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">
            Target completion date
          </span>
          <Input
            type="date"
            defaultValue="2027-02-15"
            className="bg-surface py-2 text-body-md tabular-nums"
          />
        </label>

        <label className="flex flex-col gap-1.5">
          <span className="text-label-md text-on-surface">Priority</span>
          <Select defaultValue="Medium" className="w-full">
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
            placeholder="https://..."
            className="bg-surface py-2 text-body-md"
          />
        </label>

        <div className="md:col-span-2 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <span className="text-label-sm text-text-secondary">
            UI preview only — form submission and persistence are disabled in
            Phase 2.
          </span>
          <div className="flex items-center gap-3">
            <Link
              href="/courses"
              className={buttonVariants({ variant: "outline" })}
            >
              Cancel
            </Link>
            <Button type="button" variant="default">
              Create Course
            </Button>
          </div>
        </div>
      </form>
    </section>
  );
}
