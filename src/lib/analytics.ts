import { DAY_MS, GOAL_START, dayRange, dayStartMs, studyDay, type Instant } from "./dates";
import type { Rest, Session, StudyState } from "./study";

export { GOAL_START, dayRange, dayStartMs, shiftDay, studyDay, periodBounds } from "./dates";
export type { Instant, Period } from "./dates";

export interface DayStats {
  day: string;
  seconds: number;
  goalMinutes: number;
  rest: Rest | undefined;
  subjectSeconds: Record<string, number>;
  sessions: Session[];
}

function restForDay(state: StudyState, day: string) {
  return state.rests.find((rest) => rest.startDay <= day && day <= rest.endDay);
}

function scheduledMinutes(state: StudyState, day: string): number {
  let effective: { day: string; minutes: number } | undefined;
  for (const goal of state.goals) {
    if (goal.day <= day && (!effective || effective.day < goal.day)) effective = goal;
  }
  return day < GOAL_START ? 0 : effective?.minutes ?? 0;
}

export function goalForDay(state: StudyState, day: string): number {
  return restForDay(state, day) ? 0 : scheduledMinutes(state, day);
}

function dictionary(): Record<string, number> {
  return Object.create(null) as Record<string, number>;
}

function addSegment(day: DayStats, session: Session, seconds: number) {
  day.sessions.push(session);
  day.seconds += seconds;
  day.subjectSeconds[session.subjectId] = (day.subjectSeconds[session.subjectId] ?? 0) + seconds;
}

function collectDays(state: StudyState, startDay: string, endDay: string, now: Instant): DayStats[] {
  const days = dayRange(startDay, endDay).map((day): DayStats => {
    const rest = restForDay(state, day);
    return { day, rest, seconds: 0, goalMinutes: rest ? 0 : scheduledMinutes(state, day), subjectSeconds: dictionary(), sessions: [] };
  });
  if (days.length === 0) return days;
  const firstMs = dayStartMs(startDay);
  const limitMs = dayStartMs(endDay) + DAY_MS;
  const nowMs = new Date(now).getTime();
  for (const session of state.sessions) {
    if (session.day !== null && session.minutes !== null) {
      if (session.day >= startDay && session.day <= endDay) {
        const index = (dayStartMs(session.day) - firstMs) / DAY_MS;
        addSegment(days[index], session, session.minutes * 60);
      }
      continue;
    }
    if (!session.startedAt) continue;
    const startMs = Math.max(firstMs, Date.parse(session.startedAt));
    const endMs = Math.min(limitMs, session.endedAt ? Date.parse(session.endedAt) : nowMs);
    for (let cursor = startMs; cursor < endMs;) {
      const index = Math.floor((cursor - firstMs) / DAY_MS);
      const boundary = Math.min(endMs, firstMs + (index + 1) * DAY_MS);
      addSegment(days[index], session, (boundary - cursor) / 1000);
      cursor = boundary;
    }
  }
  return days;
}

export function dayStats(state: StudyState, day: string, now: Instant = Date.now()): DayStats {
  return collectDays(state, day, day, now)[0];
}

export function summary(state: StudyState, startDay: string, endDay: string, now: Instant = Date.now()) {
  const days = collectDays(state, startDay, endDay, now);
  const subjectSeconds = dictionary();
  const categorySeconds = dictionary();
  let seconds = 0;
  let goalMinutes = 0;
  for (const day of days) {
    seconds += day.seconds;
    goalMinutes += day.goalMinutes;
    for (const [id, value] of Object.entries(day.subjectSeconds)) {
      subjectSeconds[id] = (subjectSeconds[id] ?? 0) + value;
    }
  }
  for (const subject of state.subjects) {
    const value = subjectSeconds[subject.id];
    if (value !== undefined) {
      categorySeconds[subject.categoryId] = (categorySeconds[subject.categoryId] ?? 0) + value;
    }
  }
  return { days, seconds, goalMinutes, subjectSeconds, categorySeconds };
}

export function cumulative(state: StudyState, endDay: string, now: Instant = Date.now()) {
  const today = studyDay(now);
  const days = collectDays(state, GOAL_START, endDay < today ? endDay : today, now);
  let actualSeconds = 0;
  let goalSeconds = 0;
  return days.map((day) => {
    actualSeconds += day.seconds;
    goalSeconds += day.goalMinutes * 60;
    return { day: day.day, actualSeconds, goalSeconds };
  });
}
