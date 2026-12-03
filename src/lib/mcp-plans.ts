import { forSessionDays } from "./analytics";
import { DAY_MS, dayRange, dayStartMs, shiftDay, studyDay } from "./dates";
import { pageItems, resolvePeriod, selectSubjects, type StudyPeriodInput } from "./mcp-common";
import { schedulePlan, schedulePlanPlacements, sessionSeconds, type ScheduledDay } from "./plans";
import { StudyError, type Lesson, type Session, type StudyActivity, type StudyState, type Subject } from "./study";

export interface PlanInput extends StudyPeriodInput {
  subject?: string;
}

export interface LessonHistoryInput {
  lessonId?: string;
  subject?: string;
  title?: string;
  offset?: number;
  limit?: number;
}

// The end of a timed record is exclusive: a session ending at 05:00 belongs to the preceding day.
function lastStudyDay(session: Session, now: Date) {
  if (session.day) return session.day;
  const end = session.endedAt ? Date.parse(session.endedAt) : now.getTime();
  return studyDay(Math.max(Date.parse(session.startedAt!), end - 1));
}

function progress(records: Session[], now: Date) {
  const activitySeconds: Record<StudyActivity, number> = { lecture: 0, review: 0, unspecified: 0 };
  const activityCounts: Record<StudyActivity, number> = { lecture: 0, review: 0, unspecified: 0 };
  const lastRecordedDay: Record<StudyActivity, string | null> = { lecture: null, review: null, unspecified: null };
  let activeActivity: StudyActivity | null = null;
  let totalSeconds = 0;
  for (const record of records) {
    const activity = record.activity ?? "unspecified";
    const seconds = sessionSeconds(record, now);
    totalSeconds += seconds;
    activitySeconds[activity] += seconds;
    activityCounts[activity]++;
    if (record.startedAt && !record.endedAt) {
      activeActivity = activity;
    } else {
      const day = lastStudyDay(record, now);
      if (!lastRecordedDay[activity] || day > lastRecordedDay[activity]) lastRecordedDay[activity] = day;
    }
  }
  return { studied: totalSeconds >= 1, totalSeconds, activitySeconds, activityCounts, lastRecordedDay, activeActivity, recordCount: records.length };
}

function lessonDescriptor(lesson: Lesson, index: number) {
  return { lessonId: lesson.id, lessonNumber: index + 1, title: lesson.title };
}

function dayDescriptor(subject: Subject, day: ScheduledDay) {
  return {
    subjectId: subject.id, subjectName: subject.name,
    planDayId: day.id, planDayNumber: day.number, scheduledStudyDay: day.date,
    ...(day.missed ? { missed: true } : {}),
    ...(day.repeatedFrom ? { repeated: true, repeatedFromStudyDay: day.repeatedFrom } : {}),
    ...(day.rescheduled ? { rescheduled: true } : {}),
  };
}

export function getStudyPlan(state: StudyState, args: PlanInput, now: Date) {
  const { startDay, endDay } = resolvePeriod(args, now);
  const subjects = selectSubjects(state, args.subject);
  const byLesson = Map.groupBy(state.sessions.filter((s) => s.mode !== "side" && s.lessonId), (s) => s.lessonId!);
  const byDayOnly = Map.groupBy(state.sessions.filter((s) => s.mode !== "side" && s.planDayId && !s.lessonId), (s) => s.planDayId!);
  const plans = subjects.flatMap((subject) => schedulePlanPlacements(state, subject.id)
    .filter((day) => day.date >= startDay && day.date <= endDay)
    .map((day) => ({
      ...dayDescriptor(subject, day),
      dayOnlySeconds: (byDayOnly.get(day.id) ?? []).reduce((sum, s) => sum + sessionSeconds(s, now), 0),
      lessons: day.lessons.map((lesson, index) => ({
        ...lessonDescriptor(lesson, index), ...progress(byLesson.get(lesson.id) ?? [], now),
      })),
    })));
  const plansByDate = Map.groupBy(plans, (plan) => plan.scheduledStudyDay);
  const days = dayRange(startDay, endDay).map((day) => ({
    studyDay: day,
    rests: state.rests.filter((rest) => rest.startDay <= day && day <= rest.endDay),
    plans: plansByDate.get(day) ?? [],
  }));
  return { startDay, endDay, days };
}

// Compress whole intervening days into one range, including for a timer left on for a long time.
function recordAllocations(record: Session, now: Date) {
  const first = record.day ?? studyDay(record.startedAt!);
  const last = lastStudyDay(record, now);
  const ranges: { startDay: string; endDay: string; secondsPerDay: number }[] = [];
  const addEdge = (day: string) => {
    const from = dayStartMs(day);
    forSessionDays(record, from, from + DAY_MS, now.getTime(), (_, seconds) => {
      ranges.push({ startDay: day, endDay: day, secondsPerDay: seconds });
    });
  };
  addEdge(first);
  if (first < last) {
    if (dayStartMs(last) - dayStartMs(first) > DAY_MS) {
      ranges.push({ startDay: shiftDay(first, 1), endDay: shiftDay(last, -1), secondsPerDay: DAY_MS / 1000 });
    }
    addEdge(last);
  }
  return ranges;
}

export function getLessonHistory(state: StudyState, args: LessonHistoryInput, now: Date) {
  const title = args.title?.trim();
  if (!args.lessonId && !title) throw new StudyError("차시 ID 또는 찾을 차시 제목을 지정해 줘.");
  const candidates = [];
  for (const subject of selectSubjects(state, args.subject)) {
    for (const day of schedulePlan(state, subject.id)) {
      for (const [index, lesson] of day.lessons.entries()) {
        if (args.lessonId && lesson.id !== args.lessonId) continue;
        if (title && !lesson.title.includes(title)) continue;
        const scheduledStudyDays = [...new Set([day.date, ...(day.placements?.map((placement) => placement.date) ?? [])])].sort();
        candidates.push({
          ...dayDescriptor(subject, day), ...lessonDescriptor(lesson, index),
          ...(scheduledStudyDays.length > 1 ? { scheduledStudyDays } : {}),
        });
      }
    }
  }
  const exact = candidates.filter(candidate => candidate.title === title);
  const matches = exact.length ? exact : candidates;
  if (!matches.length) throw new StudyError("요청한 차시를 찾을 수 없어. 공부 계획에서 차시 ID와 제목을 확인해 줘.", 404);
  if (matches.length > 1) {
    const examples = matches.slice(0, 8).map((m) => `${m.subjectName} 계획 ${m.planDayNumber}일차 · ${m.title} (${m.lessonId})`);
    throw new StudyError(`일치하는 차시가 ${matches.length}개야. 과목이나 차시 ID를 지정해 줘. ${examples.join(", ")}`);
  }
  const lesson = matches[0];
  const records = state.sessions.filter((s) =>
    s.mode !== "side" && s.subjectId === lesson.subjectId && s.lessonId === lesson.lessonId,
  );
  records.sort((a, b) => {
    const byDay = lastStudyDay(b, now).localeCompare(lastStudyDay(a, now));
    if (byDay) return byDay;
    if (a.startedAt && b.startedAt) return Date.parse(b.startedAt) - Date.parse(a.startedAt) || a.id.localeCompare(b.id);
    if (a.startedAt) return -1;
    if (b.startedAt) return 1;
    return a.id.localeCompare(b.id);
  });
  const page = pageItems(records, args.offset, args.limit);
  return {
    ...lesson, ...progress(records, now),
    records: { ...page, items: page.items.map((s) => ({
      sessionId: s.id, activity: s.activity ?? "unspecified", startedAt: s.startedAt, endedAt: s.endedAt,
      enteredStudyDay: s.day, enteredMinutes: s.minutes, totalSeconds: sessionSeconds(s, now),
      running: s.startedAt !== null && s.endedAt === null, studyDayAllocations: recordAllocations(s, now), memo: s.memo,
    })) },
  };
}
