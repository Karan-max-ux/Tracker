import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

interface PlaceholderPageProps {
  title: string;
  description: string;
  milestoneNote?: string;
}

export function PlaceholderPage({
  title,
  description,
  milestoneNote,
}: PlaceholderPageProps) {
  return (
    <>
      <PageHeader title={title} description={description} />

      <Card className="p-8 sm:p-10 items-start gap-4">
        <Badge variant="subtle">Phase 1 Placeholder</Badge>
        <div className="flex flex-col gap-1.5 max-w-xl">
          <h3 className="font-title text-title-md text-on-surface">
            {title} view will be implemented in a later phase
          </h3>
          <p className="text-body-md text-text-secondary">
            {milestoneNote ??
              "This route is wired to the shared CourseTrack layout and navigation shell. Full screen implementation is scheduled after Phase 1 sign-off."}
          </p>
        </div>
        <Link
          href="/dashboard"
          className={buttonVariants({ variant: "outline", size: "sm" })}
        >
          <ArrowLeft className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
          <span>Back to Dashboard</span>
        </Link>
      </Card>
    </>
  );
}
