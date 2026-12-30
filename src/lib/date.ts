import { format, parseISO } from "date-fns";

/**
 * Returns a calendar date formatted as YYYY-MM-DD in the user's local timezone.
 * Reads local calendar components directly to avoid UTC conversion bugs from toISOString().
 */
export function getLocalDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function formatShortDateBadge(isoDate: string): string {
  return format(parseISO(isoDate), "EEE, MMM d");
}

export function formatDeadlineDate(isoDate: string): string {
  return format(parseISO(isoDate), "MMM d, yyyy");
}

export function formatMinutes(minutes: number): string {
  return `${minutes} min`;
}
