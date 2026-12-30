"use client";

import { useState } from "react";
import { AlertCircle, Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { AssistantActionProposal } from "@/types/assistant";

interface AssistantActionCardProps {
  proposal: AssistantActionProposal;
  onConfirm: (proposal: AssistantActionProposal) => void;
  onCancel: (proposal: AssistantActionProposal) => void;
}

const KIND_LABELS: Record<AssistantActionProposal["kind"], string> = {
  create_session: "Create Session",
  create_task: "Create Task",
  reschedule_session: "Reschedule Session",
};

export function AssistantActionCard({
  proposal,
  onConfirm,
  onCancel,
}: AssistantActionCardProps) {
  const [submitting, setSubmitting] = useState(false);

  const isPending = proposal.status === "pending" && !submitting;

  function handleConfirm() {
    if (!isPending) return;
    setSubmitting(true);
    try {
      onConfirm(proposal);
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    if (!isPending) return;
    onCancel(proposal);
  }

  return (
    <div
      data-action-kind={proposal.kind}
      data-action-status={proposal.status}
      className="p-3.5 rounded bg-surface-subtle border border-border-strong flex flex-col gap-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <Badge variant="outline">{KIND_LABELS[proposal.kind]}</Badge>
          <span className="text-label-md text-on-surface break-words">
            {proposal.summary}
          </span>
        </div>

        {proposal.status === "confirmed" && (
          <Badge variant="default" className="shrink-0">
            Confirmed
          </Badge>
        )}
        {proposal.status === "cancelled" && (
          <Badge variant="subtle" className="shrink-0">
            Cancelled
          </Badge>
        )}
        {proposal.status === "failed" && (
          <Badge variant="outline" className="border-primary shrink-0">
            Failed
          </Badge>
        )}
      </div>

      {/* Proposed Details */}
      <div className="text-body-sm text-secondary flex flex-wrap gap-x-4 gap-y-1 tabular-nums">
        {proposal.kind === "create_session" && (
          <>
            <span>Title: {proposal.payload.title}</span>
            <span>Date: {proposal.payload.date}</span>
            <span>
              Time: {proposal.payload.startTime} – {proposal.payload.endTime}
            </span>
          </>
        )}
        {proposal.kind === "create_task" && (
          <>
            <span>Title: {proposal.payload.title}</span>
            <span>Due: {proposal.payload.dueDate}</span>
            <span>Priority: {proposal.payload.priority}</span>
            {proposal.payload.durationMinutes && (
              <span>Est.: {proposal.payload.durationMinutes} min</span>
            )}
          </>
        )}
        {proposal.kind === "reschedule_session" && (
          <>
            <span>Session: {proposal.payload.sessionTitle}</span>
            <span>New date: {proposal.payload.date}</span>
            <span>
              New time: {proposal.payload.startTime} –{" "}
              {proposal.payload.endTime}
            </span>
          </>
        )}
      </div>

      {proposal.status === "failed" && proposal.error && (
        <div
          role="alert"
          className="inline-flex items-start gap-1.5 text-label-sm text-on-surface"
        >
          <AlertCircle
            className="w-3.5 h-3.5 shrink-0 mt-0.5 stroke-[1.75]"
            aria-hidden="true"
          />
          <span>{proposal.error}</span>
        </div>
      )}

      {proposal.status === "pending" && (
        <div className="flex items-center justify-end gap-2 pt-1.5 border-t border-border">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!isPending}
            onClick={handleCancel}
          >
            <X className="w-3.5 h-3.5 stroke-[1.75]" aria-hidden="true" />
            <span>Cancel</span>
          </Button>
          <Button
            type="button"
            variant="default"
            size="sm"
            disabled={!isPending}
            onClick={handleConfirm}
          >
            <Check className="w-3.5 h-3.5 stroke-[2]" aria-hidden="true" />
            <span>Confirm</span>
          </Button>
        </div>
      )}
    </div>
  );
}
