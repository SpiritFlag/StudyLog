export const GOAL_START = "2026-11-29";
export const DAY_MS = 86_400_000;
export type Instant = string | Date | number;

// In modern Seoul, the next study day begins at 20:00 UTC on the preceding UTC day.
const STUDY_OFFSET_MS = 4 * 60 * 60 * 1000;

export function studyDay(instant: Instant = Date.now()): string {
  const ms = new Date(instant).getTime();
  return new Date(ms + STUDY_OFFSET_MS).toISOString().slice(0, 10);
}

export function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

export function dayStartMs(day: string): number {
  return Date.parse(day + "T05:00:00+09:00");
}

export function shiftDay(day: string, days: number): string {
  return studyDay(dayStartMs(day) + days * DAY_MS);
}

export function dayRange(startDay: string, endDay: string): string[] {
  const days = [];
  const end = dayStartMs(endDay);
  for (let ms = dayStartMs(startDay); ms <= end; ms += DAY_MS) days.push(studyDay(ms));
  return days;
}

export type Period = "day" | "week" | "month";

export function periodBounds(day: string, period: Period, offset = 0) {
  if (period === "day") {
    const date = shiftDay(day, offset);
    return { startDay: date, endDay: date };
  }
  const date = new Date(day + "T00:00:00Z");
  if (period === "week") {
    const monday = shiftDay(day, offset * 7 - ((date.getUTCDay() + 6) % 7));
    return { startDay: monday, endDay: shiftDay(monday, 6) };
  }
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + offset);
  const startDay = date.toISOString().slice(0, 10);
  date.setUTCMonth(date.getUTCMonth() + 1, 0);
  return { startDay, endDay: date.toISOString().slice(0, 10) };
}
