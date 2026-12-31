export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

export interface DayParts {
  year: number;
  month: number;
  day: number;
}

const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export function utcDay(year: number, month: number, day: number): Date {
  const date = new Date(Date.UTC(2000, month, day));
  date.setUTCFullYear(year, month, day);
  return date;
}

/** Reads a `YYYY-MM-DD` key, rejecting days the month does not have. */
export function parseDay(key: string): Date | null {
  const found = DAY_PATTERN.exec(key);
  if (!found) return null;
  const date = utcDay(Number(found[1]), Number(found[2]) - 1, Number(found[3]));
  return dayKey(date) === key ? date : null;
}

export function dayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function todayKey(now = new Date()): string {
  return dayKey(utcDay(now.getFullYear(), now.getMonth(), now.getDate()));
}

export function addDays(date: Date, days: number): Date {
  return utcDay(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + days);
}

export function addMonths(date: Date, months: number): Date {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const last = utcDay(year, month + 1, 0).getUTCDate();
  return utcDay(year, month, Math.min(date.getUTCDate(), last));
}

export function mondayIndex(date: Date): number {
  return (date.getUTCDay() + 6) % 7;
}

export function longDay(date: Date): string {
  return `${date.getUTCDate()} ${MONTH_NAMES[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function shortMonth(month: number): string {
  return MONTH_NAMES[month].slice(0, 3);
}

export function shortDay(date: Date): string {
  return `${date.getUTCDate()} ${shortMonth(date.getUTCMonth())} ${date.getUTCFullYear()}`;
}

/** Splits a `start/end` interval into its two days. */
export function parseRange(value: string): [string, string] | null {
  const [start = "", end = ""] = value.split("/");
  if (!parseDay(start) || !parseDay(end)) return null;
  return start <= end ? [start, end] : [end, start];
}

export function formatRange(start: Date, end: Date): string {
  const sameYear = start.getUTCFullYear() === end.getUTCFullYear();
  if (sameYear && start.getUTCMonth() === end.getUTCMonth()) {
    return `${start.getUTCDate()} to ${shortDay(end)}`;
  }
  const first = sameYear
    ? `${start.getUTCDate()} ${shortMonth(start.getUTCMonth())}`
    : shortDay(start);
  return `${first} to ${shortDay(end)}`;
}
