import { AlertCircle, AlertTriangle, Info, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";

export function PartialImportState() {
  return (
    <div className="bg-surface border border-border rounded-md p-5 flex items-start gap-3">
      <Info
        className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
        aria-hidden="true"
      />
      <div className="flex flex-col gap-1">
        <h4 className="text-label-lg text-on-surface">
          Course metadata imported partially
        </h4>
        <p className="text-body-sm text-text-secondary">
          Title and total duration were extracted, but individual lesson
          durations are unavailable on this platform. You can edit them manually
          below.
        </p>
      </div>
    </div>
  );
}

export function LoadingImportState() {
  return (
    <div className="bg-surface border border-border rounded-md p-6 flex items-center gap-3">
      <Loader2
        className="w-4 h-4 text-on-surface animate-spin stroke-[1.75] shrink-0"
        aria-hidden="true"
      />
      <span className="text-body-md text-on-surface">
        Extracting modules and lesson durations...
      </span>
    </div>
  );
}

export function InvalidUrlState() {
  return (
    <div
      role="alert"
      className="bg-surface border border-primary rounded-md p-4 flex items-center gap-3"
    >
      <AlertCircle
        className="w-4 h-4 text-on-surface shrink-0 stroke-[1.75]"
        aria-hidden="true"
      />
      <span className="text-body-sm text-on-surface">
        Please enter a valid http:// or https:// course URL before importing.
      </span>
    </div>
  );
}

interface FailedImportStateProps {
  onUseManualEntry: () => void;
}

export function FailedImportState({ onUseManualEntry }: FailedImportStateProps) {
  return (
    <div className="bg-surface border border-border rounded-md p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle
          className="w-4 h-4 text-on-surface mt-0.5 shrink-0 stroke-[1.75]"
          aria-hidden="true"
        />
        <div className="flex flex-col gap-1">
          <h4 className="text-label-lg text-on-surface">
            Automatic extraction unavailable
          </h4>
          <p className="text-body-sm text-text-secondary">
            This platform restricts automated syllabus access. Switch to Manual
            Entry to add your course details.
          </p>
        </div>
      </div>
      <Button
        variant="default"
        size="sm"
        onClick={onUseManualEntry}
        className="shrink-0 self-start"
      >
        Use Manual Entry
      </Button>
    </div>
  );
}
