import {
  createAssistantId,
  findNextAvailableSlot,
} from "@/lib/assistant-service";
import { getLocalDaysUntil } from "@/lib/date";
import type {
  AIProviderRequest,
  AIProviderResponse,
  AssistantActionProposal,
  AssistantContextPayload,
  AssistantPlanCard,
} from "@/types/assistant";

function formatHours(minutes: number): string {
  return `${(Math.max(0, minutes) / 60).toFixed(1)}h`;
}

function formatCourseRemaining(course: {
  remainingMinutes: number;
  remainingDurationState?: "known" | "mixed" | "all-unknown";
}): string {
  if (course.remainingDurationState === "all-unknown") {
    return "duration unknown";
  }
  if (course.remainingDurationState === "mixed") {
    return course.remainingMinutes > 0
      ? `${formatHours(course.remainingMinutes)} + unknown remaining`
      : "duration unknown";
  }
  return `${formatHours(course.remainingMinutes)} remaining`;
}

function getPreferredDuration(ctx: AssistantContextPayload): number {
  const { minSessionMinutes, preferredSessionMinutes, maxSessionMinutes } =
    ctx.preferences;
  return Math.max(
    minSessionMinutes || 15,
    Math.min(preferredSessionMinutes || 45, maxSessionMinutes || 120),
  );
}

function pickPriorityCourse(ctx: AssistantContextPayload) {
  const active = ctx.courses.filter((c) => c.status === "In Progress");
  const notStarted = ctx.courses.filter((c) => c.status === "Not Started");
  const pool = active.length > 0 ? active : notStarted;
  if (pool.length === 0) return null;

  return [...pool].sort((a, b) => {
    const aUrgent = a.priority === "Urgent" ? 0 : 1;
    const bUrgent = b.priority === "Urgent" ? 0 : 1;
    if (aUrgent !== bUrgent) return aUrgent - bUrgent;
    if (b.remainingMinutes !== a.remainingMinutes) {
      return b.remainingMinutes - a.remainingMinutes;
    }
    return a.targetDate.localeCompare(b.targetDate);
  })[0];
}

function isGeneralKnowledgeQuestion(query: string): boolean {
  const workspaceTerms =
    /\b(course|courses|task|tasks|deadline|deadlines|schedule|session|sessions|progress|analytics|week|weekly|today|tomorrow|overdue|missed|uncompleted|plan|priority|prioritize|reschedule|move|revision|revise|target|goal|study|add|create)\b/i;
  if (workspaceTerms.test(query)) return false;

  const knowledgeTerms =
    /\b(explain|what is|how does|how do|define|difference between|algorithm|recursion|closure|javascript|typescript|python|react|next\.?js|sql|css|html|binary search|big o|complexity|database|api|promise|async|docker|kubernetes)\b/i;
  return knowledgeTerms.test(query);
}

function extractTaskTitle(query: string): string {
  const match = query.match(
    /(?:create|add)\s+(?:a\s+)?task(?:\s+(?:to|for|called|named))?\s+["']?([^"'\n.!?]+)["']?/i,
  );
  if (match && match[1]?.trim()) {
    const cleaned = match[1].trim();
    return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
  }
  return "Focused course review";
}

function respondWithoutContext(query: string): AIProviderResponse {
  if (isGeneralKnowledgeQuestion(query)) {
    return {
      sourceMode: "local-fallback",
      content:
        "General programming and computer science explanations require an external AI provider (configure OPENAI_API_KEY on the server). Local Mode can only answer using your CourseTrack data when \"Include workspace context\" is turned on.",
    };
  }

  return {
    sourceMode: "local-fallback",
    content:
      "Workspace context is currently OFF, so I haven't read your courses, tasks, sessions, availability, or analytics. Turn on \"Include workspace context\" (the paperclip button below) and ask again for live recommendations, or configure OPENAI_API_KEY on the server for general learning Q&A.",
  };
}

/**
 * Deterministic rule-based assistant operating strictly on live CourseTrack context.
 * Never fabricates data and never pretends to be a live LLM.
 */
export function generateLocalFallbackReply(
  request: AIProviderRequest,
): AIProviderResponse {
  const lastUser = [...request.messages]
    .reverse()
    .find((m) => m.role === "user");
  const query = (lastUser?.content ?? "").trim();
  const q = query.toLowerCase();

  if (!request.includeContext || !request.context || !request.context.todayDate) {
    return respondWithoutContext(query);
  }

  const ctx = request.context;
  const sessionMinutes = getPreferredDuration(ctx);
  const proposals: AssistantActionProposal[] = [];

  // 1. Explicit create task request
  if (/\b(create|add)\s+(?:a\s+)?task\b/i.test(q)) {
    const priorityCourse = pickPriorityCourse(ctx);
    const title = extractTaskTitle(query);
    proposals.push({
      id: createAssistantId("act"),
      kind: "create_task",
      summary: `Create task "${title}" due ${ctx.todayDate}`,
      status: "pending",
      payload: {
        title,
        dueDate: ctx.todayDate,
        priority: "Medium",
        courseId: priorityCourse?.id,
        durationMinutes: sessionMinutes,
      },
    });
    return {
      sourceMode: "local-fallback",
      content:
        `I've prepared a task proposal below${priorityCourse ? ` linked to ${priorityCourse.shortTitle}` : ""}. Nothing has been saved yet — review and click Confirm to add it to your Tasks.`,
      actionProposals: proposals,
    };
  }

  // 2. Reschedule / catch-up on uncompleted past sessions
  if (/\b(reschedule|move|catch\s*up|missed|uncompleted)\b/i.test(q)) {
    const pastSession = ctx.sessions.uncompletedPast[0];
    const overdueList = ctx.tasks.overdue;

    if (pastSession) {
      const slot = findNextAvailableSlot(ctx, sessionMinutes, {
        excludeSessionId: pastSession.id,
      });
      if (slot) {
        proposals.push({
          id: createAssistantId("act"),
          kind: "reschedule_session",
          summary: `Reschedule "${pastSession.title}" to ${slot.date} (${slot.startTime} – ${slot.endTime})`,
          status: "pending",
          payload: {
            sessionId: pastSession.id,
            sessionTitle: pastSession.title,
            date: slot.date,
            startTime: slot.startTime,
            endTime: slot.endTime,
          },
        });
      }

      const overdueNote =
        overdueList.length > 0
          ? ` You also have ${overdueList.length} overdue ${overdueList.length === 1 ? "task" : "tasks"} (${overdueList.slice(0, 3).map((t) => t.title).join(", ")}).`
          : "";
      const windowNote = slot?.usedFallbackPreferenceWindow
        ? " No weekly availability windows are enabled yet, so this slot uses your preferred study hours while avoiding active commitments and existing sessions."
        : "";

      return {
        sourceMode: "local-fallback",
        content: slot
          ? `Your earliest uncompleted past session is "${pastSession.title}" (originally ${pastSession.date}, ${pastSession.startTime} – ${pastSession.endTime}).${overdueNote} I found an open slot on ${slot.date} (${slot.startTime} – ${slot.endTime}).${windowNote} Confirm below to reschedule it.`
          : `You have ${ctx.sessions.uncompletedPast.length} uncompleted past ${ctx.sessions.uncompletedPast.length === 1 ? "session" : "sessions"} ("${pastSession.title}" on ${pastSession.date}),${overdueNote} but I couldn't find an open ${sessionMinutes}-minute slot in the next 7 days without conflicting with commitments or sessions.`,
        actionProposals: proposals.length > 0 ? proposals : undefined,
      };
    }

    if (overdueList.length > 0) {
      const top = overdueList[0];
      const slot = findNextAvailableSlot(ctx, sessionMinutes);
      if (slot) {
        proposals.push({
          id: createAssistantId("act"),
          kind: "create_session",
          summary: `Schedule catch-up session for "${top.title}" on ${slot.date} (${slot.startTime} – ${slot.endTime})`,
          status: "pending",
          payload: {
            title: `Catch-up: ${top.title}`,
            date: slot.date,
            startTime: slot.startTime,
            endTime: slot.endTime,
            courseId: top.courseId,
            taskId: top.id,
          },
        });
      }
      return {
        sourceMode: "local-fallback",
        content: `You have no uncompleted past study sessions, and ${overdueList.length} overdue ${overdueList.length === 1 ? "task" : "tasks"}: ${overdueList.slice(0, 4).map((t) => `${t.title} (due ${t.dueDate})`).join("; ")}.${slot ? ` I've suggested a ${sessionMinutes}-minute catch-up session on ${slot.date} (${slot.startTime} – ${slot.endTime}). Confirm to add it to your calendar.` : ""}`,
        actionProposals: proposals.length > 0 ? proposals : undefined,
      };
    }

    return {
      sourceMode: "local-fallback",
      content:
        "You're caught up — there are no uncompleted past study sessions and no overdue tasks in your workspace.",
    };
  }

  // 3. Deadlines overview
  if (/\b(deadline|deadlines|due|january|target date)\b/i.test(q)) {
    const upcoming = ctx.courses
      .filter((c) => c.status !== "Completed")
      .map((c) => ({
        course: c,
        daysLeft: getLocalDaysUntil(c.targetDate, ctx.todayDate),
      }))
      .filter((item) => item.daysLeft !== null && item.daysLeft >= 0)
      .sort((a, b) => (a.daysLeft ?? 999) - (b.daysLeft ?? 999))
      .slice(0, 5);

    if (upcoming.length === 0) {
      return {
        sourceMode: "local-fallback",
        content:
          "No active course deadlines are scheduled from today onward. You can set target dates on your courses anytime.",
      };
    }

    const lines = upcoming.map(
      ({ course, daysLeft }) =>
        `• ${course.title}: ${course.targetDate} (${daysLeft === 0 ? "due today" : daysLeft === 1 ? "1 day left" : `${daysLeft} days left`}) · ${course.progress}% done · ${formatCourseRemaining(course)}`,
    );
    return {
      sourceMode: "local-fallback",
      content: `Upcoming course deadlines based on your live records:\n${lines.join("\n")}\n\nNote: These are your stored target dates, not auto-generated forecasts.`,
    };
  }

  // 4. Progress & weekly target summary
  if (/\b(progress|analytics|weekly|report|summary|consistent|consistency)\b/i.test(q)) {
    const a = ctx.analytics;
    const targetText =
      a.weeklyTargetPercent !== null
        ? `${a.weeklyTargetPercent}% of your ${formatHours(ctx.preferences.weeklyTargetMinutes)} weekly target`
        : "no weekly target set";
    const predText = a.nextPredictedCompletion
      ? `Based on your trailing 14-day pace, next projected completion is ${a.nextPredictedCompletion}.`
      : "There is insufficient recent study history (need at least 3 distinct completed days in the last 14 days) to project a completion date.";

    return {
      sourceMode: "local-fallback",
      content: `Live progress snapshot (completed scheduled duration is a proxy, not verified timer time):\n• Overall course progress: ${a.overallCourseProgress}% across ${ctx.courses.length} ${ctx.courses.length === 1 ? "course" : "courses"}\n• All-time completed: ${a.totalCompletedHours.toFixed(1)}h\n• Current week (Mon–Sun): ${a.weekCompletedHours.toFixed(1)}h completed / ${a.weekPlannedHours.toFixed(1)}h planned (${targetText})\n• Task completion rate (30d): ${a.taskCompletionRate !== null ? `${a.taskCompletionRate}%` : "—"}\n• Uncompleted past sessions (30d): ${a.uncompletedPastSessionsCount}\n• Most studied course (30d): ${a.mostStudiedCourse ?? "None yet"}\n\n${predText}`,
    };
  }

  // 5. Revision recommendations
  if (/\b(revision|revise|review)\b/i.test(q)) {
    const candidates = ctx.courses
      .filter((c) => c.completedLessons > 0)
      .sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    if (candidates.length === 0) {
      return {
        sourceMode: "local-fallback",
        content:
          "None of your courses have completed lessons yet to schedule revision for. Focus on completing your first module before adding revision blocks.",
      };
    }

    const top = candidates[0];
    const slot = findNextAvailableSlot(ctx, sessionMinutes);
    if (slot) {
      proposals.push({
        id: createAssistantId("act"),
        kind: "create_session",
        summary: `Schedule revision for ${top.shortTitle} on ${slot.date} (${slot.startTime} – ${slot.endTime})`,
        status: "pending",
        payload: {
          title: `Revision: ${top.shortTitle}`,
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          courseId: top.id,
          description: "Review completed lessons ahead of target date.",
        },
      });
    }

    return {
      sourceMode: "local-fallback",
      content: `Based on completed lessons and nearest target dates, I recommend revising ${top.title} (${top.completedLessons}/${top.totalLessons} lessons completed, target ${top.targetDate}).${slot ? ` I found an open ${sessionMinutes}-minute slot on ${slot.date} (${slot.startTime} – ${slot.endTime}). Confirm below to schedule it.` : ""}`,
      actionProposals: proposals.length > 0 ? proposals : undefined,
    };
  }

  // 6. Task summary
  if (/\b(task|tasks|todo|to-do)\b/i.test(q)) {
    const o = ctx.tasks.overdue;
    const t = ctx.tasks.today;
    const u = ctx.tasks.upcoming;
    return {
      sourceMode: "local-fallback",
      content: `Here is your live task summary for ${ctx.todayDate}:\n• Overdue: ${o.length}${o.length > 0 ? ` (${o.slice(0, 3).map((x) => x.title).join(", ")})` : ""}\n• Due today: ${t.length}${t.length > 0 ? ` (${t.slice(0, 4).map((x) => `${x.title} [${x.status}]`).join(", ")})` : ""}\n• Upcoming: ${u.length}${u.length > 0 ? ` (${u.slice(0, 3).map((x) => `${x.title} (${x.dueDate})`).join(", ")})` : ""}`,
    };
  }

  // 7. Study plan / priority / schedule session (default live planning handler)
  if (
    /\b(plan|priority|prioritize|focus|schedule|session|study|today|recommend|suggest)\b/i.test(
      q,
    )
  ) {
    const priorityCourse = pickPriorityCourse(ctx);
    if (!priorityCourse) {
      return {
        sourceMode: "local-fallback",
        content:
          ctx.courses.length === 0
            ? "You don't have any courses yet. Add a course on My Courses so I can recommend a study plan."
            : "All of your courses are currently completed or paused. Resume a paused course or add a new course to plan study sessions.",
      };
    }

    const slot = findNextAvailableSlot(ctx, sessionMinutes);
    const nextLesson = priorityCourse.nextLessons[0];
    const planItems: AssistantPlanCard["items"] = [
      {
        id: createAssistantId("plan"),
        title: nextLesson
          ? `1. ${nextLesson}`
          : `1. Continue ${priorityCourse.shortTitle}`,
        durationLabel: `${sessionMinutes} min`,
        courseId: priorityCourse.id,
      },
    ];
    if (ctx.sessions.uncompletedPast.length > 0) {
      const past = ctx.sessions.uncompletedPast[0];
      planItems.push({
        id: createAssistantId("plan"),
        title: `2. Catch up: ${past.title}`,
        durationLabel: `${sessionMinutes} min`,
        courseId: past.courseId,
      });
    }

    const planCard: AssistantPlanCard = {
      title: `Suggested Focus Plan · ${priorityCourse.shortTitle}`,
      totalLabel: `${planItems.length * sessionMinutes} min total`,
      items: planItems,
    };

    if (slot) {
      proposals.push({
        id: createAssistantId("act"),
        kind: "create_session",
        summary: `Schedule "${priorityCourse.shortTitle}" on ${slot.date} (${slot.startTime} – ${slot.endTime})`,
        status: "pending",
        payload: {
          title: nextLesson
            ? `${priorityCourse.shortTitle} — ${nextLesson.replace(/\s*\(\d+m\)$/, "")}`
            : `Study: ${priorityCourse.shortTitle}`,
          date: slot.date,
          startTime: slot.startTime,
          endTime: slot.endTime,
          courseId: priorityCourse.id,
        },
      });
    }

    const daysLeft = getLocalDaysUntil(priorityCourse.targetDate, ctx.todayDate);
    const deadlineText =
      daysLeft !== null && daysLeft >= 0
        ? `target ${priorityCourse.targetDate} (${daysLeft === 0 ? "due today" : `${daysLeft} days left`})`
        : `target ${priorityCourse.targetDate}`;
    const fallbackNote = slot?.usedFallbackPreferenceWindow
      ? " (No weekly availability windows are enabled, so your preferred study hours were used while avoiding active commitments and existing sessions.)"
      : "";

    return {
      sourceMode: "local-fallback",
      content: `Recommendation: Prioritize ${priorityCourse.title}. It has ${formatCourseRemaining(priorityCourse)}, ${priorityCourse.progress}% completed, and ${deadlineText}.${slot ? ` Next conflict-free ${sessionMinutes}-minute slot: ${slot.date}, ${slot.startTime} – ${slot.endTime}.${fallbackNote}` : " No open conflict-free slot was found in the next 7 days."}`,
      planCard,
      actionProposals: proposals.length > 0 ? proposals : undefined,
    };
  }

  // 8. General programming / CS fallback notice
  if (isGeneralKnowledgeQuestion(query)) {
    return {
      sourceMode: "local-fallback",
      content:
        "I'm running in Local Mode without an external AI API configured, so I can't answer general programming or computer science questions directly. Configure OPENAI_API_KEY on the server to enable general learning Q&A, or ask me about your courses, tasks, deadlines, schedule, or progress.",
    };
  }

  return {
    sourceMode: "local-fallback",
    content:
      "I'm running in Local Mode (rule-based, no external LLM). Try asking about your study plan, course priorities, upcoming deadlines, overdue or today's tasks, progress summary, revision suggestions, or rescheduling uncompleted sessions.",
  };
}
