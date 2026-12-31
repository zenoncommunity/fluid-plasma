export const CHART_DAY_MS = 86_400_000;

const CHART_SHORT_DAY = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});
const CHART_MONTH_NAME = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" });
const CHART_LONG_DAY = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

export function dayTime(utcDay: string): number {
  return Date.parse(`${utcDay}T00:00:00Z`);
}

export function isoDay(time: number): string {
  return new Date(time).toISOString().slice(0, 10);
}

export function shortDay(time: number): string {
  return CHART_SHORT_DAY.format(time);
}

export function monthName(time: number): string {
  return CHART_MONTH_NAME.format(time);
}

export function longDay(time: number): string {
  return CHART_LONG_DAY.format(time);
}
