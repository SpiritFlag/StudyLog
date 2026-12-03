import { forSessionDays, studyKind, summary, type StudyKind } from "./analytics";
import { DAY_MS, dayStartMs, studyDay } from "./dates";
import { pageItems, resolvePeriod, selectSubjects, type StudyPeriodInput } from "./mcp-common";
import { schedulePlanPlacements, sessionSeconds } from "./plans";
import { activeSession, type StudyActivity, type StudyMode, type StudyState } from "./study";

type ExploreInput = StudyPeriodInput & { subject?: string };
type JournalInput = ExploreInput & {
  mode?: StudyMode;
  activity?: StudyActivity;
  lessonId?: string;
  planLink?: "lesson" | "day_only" | "none";
  hasMemo?: boolean;
  query?: string;
  offset?: number;
  limit?: number;
};

function emptyKinds(): Record<StudyKind, number> {
  return { lecture: 0, review: 0, unspecified: 0, side: 0 };
}

export function exploreStudy(state: StudyState, input: ExploreInput, now: Date) {
  const period = resolvePeriod(input, now);
  const subjects = selectSubjects(state, input.subject);
  const overall = summary(state, period.startDay, period.endDay, now);
  const from = dayStartMs(period.startDay);
  const until = dayStartMs(period.endDay) + DAY_MS;
  const bySubject = subjects.map(subject => {
    const planned = new Map(schedulePlanPlacements(state, subject.id)
      .filter(day => period.startDay <= day.date && day.date <= period.endDay)
      .map(day => [day.id, day]));
    return {
      subjectId: subject.id, subjectName: subject.name, categoryId: subject.categoryId,
      actualSeconds: overall.subjectSeconds[subject.id] ?? 0, byKindSeconds: emptyKinds(),
      plannedDayCount: planned.size,
      plannedLessonCount: Array.from(planned.values()).reduce((count, day) => count + day.lessons.length, 0),
    };
  });
  const selected = new Map(bySubject.map(row => [row.subjectId, row]));
  const selectedByKind = emptyKinds();
  for (const session of state.sessions) {
    const row = selected.get(session.subjectId);
    if (!row) continue;
    const kind = studyKind(session);
    forSessionDays(session, from, until, now.getTime(), (_date, seconds) => {
      row.byKindSeconds[kind] += seconds;
      selectedByKind[kind] += seconds;
    });
  }
  const days = overall.days.map(day => ({
    day: day.day,
    accountGoalMinutes: day.goalMinutes,
    accountActualSeconds: day.seconds,
    selectedActualSeconds: subjects.reduce((sum, subject) => sum + (day.subjectSeconds[subject.id] ?? 0), 0),
    isRest: Boolean(day.rest),
  }));
  const today = studyDay(now);
  const timer = period.startDay <= today && today <= period.endDay ? activeSession(state) : undefined;
  const timerSubject = timer && selected.get(timer.subjectId);
  return {
    period, asOf: now.toISOString(),
    account: { goalMinutes: overall.goalMinutes, actualSeconds: overall.seconds, differenceSeconds: overall.seconds - overall.goalMinutes * 60 },
    selection: { actualSeconds: bySubject.reduce((sum, subject) => sum + subject.actualSeconds, 0), byKindSeconds: selectedByKind },
    bySubject, days,
    currentTimer: timer && timerSubject ? {
      sessionId: timer.id, subjectId: timer.subjectId, subjectName: timerSubject.subjectName,
      mode: timer.mode ?? "main", activity: timer.activity ?? "unspecified",
      planDayId: timer.planDayId ?? null, lessonId: timer.lessonId ?? null,
      startedAt: timer.startedAt, elapsedSeconds: sessionSeconds(timer, now),
    } : null,
  };
}

export function searchStudyJournal(state: StudyState, input: JournalInput, now: Date) {
  const hasPeriod = [input.period, input.date, input.month, input.startDay, input.endDay].some(value => value !== undefined);
  const period = hasPeriod ? resolvePeriod(input, now) : null;
  const subjects = new Map(selectSubjects(state, input.subject).map(subject => [subject.id, subject]));
  const lessons = new Map(state.plans.flatMap(plan => plan.days.flatMap(day => day.lessons.map(lesson => [lesson.id, lesson.title] as const))));
  const needle = input.query?.trim().toLowerCase();
  const from = period ? dayStartMs(period.startDay) : 0;
  const until = period ? dayStartMs(period.endDay) + DAY_MS : 0;
  const records = state.sessions.flatMap(session => {
    const subject = subjects.get(session.subjectId);
    if (!subject || (!session.day && !session.endedAt)) return [];
    const mode = session.mode ?? "main";
    const activity = session.activity ?? "unspecified";
    const lessonId = session.lessonId ?? null;
    const planDayId = session.planDayId ?? null;
    const planLink = lessonId ? "lesson" : planDayId ? "day_only" : "none";
    const lessonTitle = lessonId ? lessons.get(lessonId) ?? null : null;
    if (input.mode && mode !== input.mode || input.activity && activity !== input.activity) return [];
    if (input.lessonId && lessonId !== input.lessonId || input.planLink && planLink !== input.planLink) return [];
    if (input.hasMemo !== undefined && Boolean(session.memo.trim()) !== input.hasMemo) return [];
    if (needle && ![subject.name, session.memo, lessonTitle].some(text => text?.toLowerCase().includes(needle))) return [];

    const fullSeconds = sessionSeconds(session, now);
    let periodSeconds = fullSeconds;
    if (period) {
      periodSeconds = 0;
      forSessionDays(session, from, until, now.getTime(), (_date, seconds) => { periodSeconds += seconds; });
      if (periodSeconds === 0) return [];
    }
    // The end of a timed session is exclusive, including when it falls exactly at 05:00.
    const firstStudyDay = session.day ?? studyDay(session.startedAt!);
    const lastStudyDay = session.day ?? studyDay(Date.parse(session.endedAt!) - 1);
    return [{
      sessionId: session.id, subjectId: subject.id, subjectName: subject.name, mode, activity,
      planLink, planDayId, lessonId, lessonTitle, memo: session.memo,
      firstStudyDay, lastStudyDay, manualDay: session.day, startedAt: session.startedAt, endedAt: session.endedAt,
      fullSeconds, periodSeconds,
    }];
  });
  records.sort((a, b) => b.lastStudyDay.localeCompare(a.lastStudyDay)
    || (b.endedAt ? Date.parse(b.endedAt) : -Infinity) - (a.endedAt ? Date.parse(a.endedAt) : -Infinity)
    || a.sessionId.localeCompare(b.sessionId));
  return { period, asOf: now.toISOString(), ...pageItems(records, input.offset, input.limit) };
}
