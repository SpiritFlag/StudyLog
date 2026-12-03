import { shiftDay, type Instant } from "./dates";
import type { PlanDay, PlanPlacement, Rest, Session, StudyState } from "./study";

export interface ScheduledDay extends PlanDay {
  number: number;
  date: string;
  missed?: boolean;
  repeated?: boolean;
  repeatedFrom?: string;
  rescheduled?: boolean;
}

function followingDay(day: string): string | null {
  return day === "9999-12-31" ? null : shiftDay(day, 1);
}

function nextAvailableDay(day: string | null, rests: Rest[], reserved: Set<string>): string {
  while (day !== null) {
    const candidate = day;
    const rest = rests.find((item) => item.startDay <= candidate && candidate <= item.endDay);
    if (rest) day = followingDay(rest.endDay);
    else if (reserved.has(day)) day = followingDay(day);
    else return day;
  }
  throw new RangeError("공부 계획의 예정일이 9999년 12월 31일을 넘어가. 시작일이나 휴식 기간을 확인해 줘.");
}

function scheduleDays(state: StudyState, subjectId: string) {
  const plan = state.plans.find((item) => item.subjectId === subjectId);
  if (!plan) return [];
  const reserved = new Set(plan.days.flatMap((day) => [
    ...(day.fixedDate ? [day.fixedDate] : []),
    ...(day.placements ?? []).map((placement) => placement.date),
  ]));
  let cursor: string | null = plan.startDay;
  return plan.days.map((day, index) => {
    const placements = day.placements ?? [];
    const active = placements.find((placement) => !placement.rescheduled);
    const date = day.fixedDate ?? active?.date ?? nextAvailableDay(cursor, state.rests, reserved);
    const primary = placements.find((placement) => placement.date === date) ?? { date };
    for (const entry of [primary, ...placements]) {
      if (!entry.rescheduled && cursor !== null && entry.date >= cursor) cursor = followingDay(entry.date);
    }
    const occurrence = (placement: PlanPlacement): ScheduledDay => ({
      ...day,
      number: index + 1,
      ...placement,
      ...(placement.repeatedFrom ? { repeated: true } : {}),
    });
    return {
      day: occurrence(primary),
      additional: placements.filter((placement) => placement.date !== date).map(occurrence),
    };
  });
}

// Plan editing and record links need one canonical placement per logical plan day.
export function schedulePlan(state: StudyState, subjectId: string): ScheduledDay[] {
  return scheduleDays(state, subjectId).map((entry) => entry.day);
}

export function schedulePlanPlacements(state: StudyState, subjectId: string): ScheduledDay[] {
  return scheduleDays(state, subjectId)
    .flatMap((entry) => [entry.day, ...entry.additional])
    .sort((left, right) => left.date.localeCompare(right.date));
}

export function sessionSeconds(session: Session, now: Instant = Date.now()): number {
  if (session.minutes !== null) return session.minutes * 60;
  if (!session.startedAt) return 0;
  const end = session.endedAt ? Date.parse(session.endedAt) : new Date(now).getTime();
  return Math.max(0, (end - Date.parse(session.startedAt)) / 1000);
}

export function lessonSeconds(state: StudyState, lessonId: string, now: Instant = Date.now()): number {
  return state.sessions.reduce((sum, session) =>
    sum + (session.lessonId === lessonId ? sessionSeconds(session, now) : 0), 0);
}
