import { format, parseISO } from "date-fns";

export function formatShortDateBadge(isoDate: string): string {
  return format(parseISO(isoDate), "EEE, MMM d");
}

export function formatDeadlineDate(isoDate: string): string {
  return format(parseISO(isoDate), "MMM d, yyyy");
}

export function formatMinutes(minutes: number): string {
  return `${minutes} min`;
}
