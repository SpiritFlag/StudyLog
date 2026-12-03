import { DAY_MS, GOAL_START, dayRange, dayStartMs, studyDay, type Instant } from "./dates";
import { DEFAULT_GROUP_ID, type Rest, type Session, type StudyActivity, type StudyMode, type StudyState } from "./study";

export { GOAL_START, dayRange, dayStartMs, shiftDay, studyDay, periodBounds } from "./dates";
export type { Instant, Period } from "./dates";

export const activityLabels: Record<StudyActivity, string> = { lecture: "강의", review: "복습", unspecified: "미분류" };
export type StudyKind = StudyActivity | "side";
export const studyKindLabels = { ...activityLabels, side: "틈공부" };
export function studyKind(session: Session): StudyKind {
  return session.mode === "side" ? "side" : session.activity ?? "unspecified";
}

export interface DayStats {
  day: string;
  seconds: number;
  goalMinutes: number;
  rest: Rest | undefined;
  subjectSeconds: Record<string, number>;
  subjectActivities: Record<string, Record<StudyActivity, number>>;
  studyKindSeconds: Record<StudyKind, number>;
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
  const activities = day.subjectActivities[session.subjectId] ??= { lecture: 0, review: 0, unspecified: 0 };
  activities[session.activity ?? "unspecified"] += seconds;
  day.studyKindSeconds[studyKind(session)] += seconds;
}

export function forSessionDays(session: Session, from: number, until: number, now: number, visit: (dateMs: number, seconds: number) => void) {
  if (session.day !== null && session.minutes !== null) {
    const dateMs = dayStartMs(session.day);
    if (dateMs >= from && dateMs < until) visit(dateMs, session.minutes * 60);
    return;
  }
  if (!session.startedAt) return;
  const start = Math.max(from, Date.parse(session.startedAt));
  const end = Math.min(until, session.endedAt ? Date.parse(session.endedAt) : now);
  for (let cursor = start; cursor < end;) {
    const dateMs = dayStartMs(studyDay(cursor));
    const boundary = Math.min(end, dateMs + DAY_MS);
    visit(dateMs, (boundary - cursor) / 1000);
    cursor = boundary;
  }
}

export function lessonSecondsOnDay(state: StudyState, day: string, now: number): Map<string, number> {
  const start = dayStartMs(day);
  const totals = new Map<string, number>();
  for (const session of state.sessions) {
    const lessonId = session.lessonId;
    if (!lessonId) continue;
    forSessionDays(session, start, start + DAY_MS, now, (_, seconds) => {
      totals.set(lessonId, (totals.get(lessonId) ?? 0) + seconds);
    });
  }
  return totals;
}

function collectDays(state: StudyState, startDay: string, endDay: string, now: Instant): DayStats[] {
  const days = dayRange(startDay, endDay).map((day): DayStats => {
    const rest = restForDay(state, day);
    return {
      day, rest, seconds: 0, goalMinutes: rest ? 0 : scheduledMinutes(state, day),
      subjectSeconds: dictionary(), subjectActivities: Object.create(null),
      studyKindSeconds: { lecture: 0, review: 0, side: 0, unspecified: 0 }, sessions: [],
    };
  });
  if (days.length === 0) return days;
  const firstMs = dayStartMs(startDay);
  const limitMs = dayStartMs(endDay) + DAY_MS;
  const nowMs = new Date(now).getTime();
  for (const session of state.sessions) {
    forSessionDays(session, firstMs, limitMs, nowMs, (dateMs, seconds) => {
      addSegment(days[(dateMs - firstMs) / DAY_MS], session, seconds);
    });
  }
  return days;
}

export function inStudyGroup(state: StudyState, groupId: string): StudyState {
  const categories = state.categories.filter((c) => (c.groupId ?? DEFAULT_GROUP_ID) === groupId);
  const categoryIds = new Set(categories.map((c) => c.id));
  const subjects = state.subjects.filter((s) => categoryIds.has(s.categoryId));
  const subjectIds = new Set(subjects.map((s) => s.id));
  return { ...state, categories, subjects, sessions: state.sessions.filter((s) => subjectIds.has(s.subjectId)) };
}

export function leadingSubject(state: StudyState, day: DayStats) {
  let best: StudyState["subjects"][number] | undefined;
  for (const subject of state.subjects) {
    if ((day.subjectSeconds[subject.id] ?? 0) > (best ? day.subjectSeconds[best.id] : 0)) best = subject;
  }
  return best;
}

export function recordOrder(a: Session, b: Session): number {
  if (!a.startedAt) return b.startedAt ? 1 : 0;
  if (!b.startedAt) return -1;
  return Date.parse(a.startedAt) - Date.parse(b.startedAt);
}

export function subjectHistory(sessions: Session[], subjectId: string, mode: StudyMode) {
  const byDay = new Map<string, { day: string; seconds: number; sessions: Session[] }>();
  for (const session of sessions) {
    if (session.subjectId !== subjectId || (session.mode ?? "main") !== mode || (!session.day && !session.endedAt)) continue;
    forSessionDays(session, -Infinity, Infinity, 0, (dateMs, seconds) => {
      const day = studyDay(dateMs);
      const row = byDay.get(day) ?? { day, seconds: 0, sessions: [] };
      row.seconds += seconds;
      row.sessions.push(session);
      byDay.set(day, row);
    });
  }
  return Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day)).map((row, index) => ({
    ...row, sessions: row.sessions.sort(recordOrder), number: mode === "main" ? index + 1 : null,
  }));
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
