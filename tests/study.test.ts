import assert from "node:assert/strict";
import test from "node:test";
import { cumulative, dayStats, GOAL_START, goalForDay, periodBounds, studyDay, summary } from "../src/lib/analytics";
import { activeSession, applyAction, createInitialState, DEFAULT_GROUP_ID, normalizeStudyState, StudyError, type Session, type StudyState } from "../src/lib/study";
import { lessonSeconds, schedulePlan, schedulePlanPlacements } from "../src/lib/plans";

const now = "2026-12-02T21:00:00+09:00";

function fixture() {
  let state = createInitialState();
  for (const id of ["accounting", "marketing"]) {
    state = applyAction(state, { type: "subject.save", id, name: id, color: "#123456", categoryId: "stage-2" }, now);
  }
  return state;
}

function save(state: StudyState, row: Partial<Session> & Pick<Session, "id">) {
  return applyAction(state, { type: "session.save", session: {
    subjectId: "accounting", startedAt: null, endedAt: null, day: null, minutes: null, memo: "", ...row,
  } }, now);
}

test("Seoul 05:00 is inclusive; date arithmetic crosses week, month and year boundaries", () => {
  assert.equal(studyDay("2026-11-28T19:59:59.999Z"), "2026-11-28");
  assert.equal(studyDay("2026-11-28T20:00:00.000Z"), GOAL_START);
  assert.deepEqual(periodBounds("2027-01-01", "week"), { startDay: "2026-12-28", endDay: "2027-01-03" });
  assert.deepEqual(periodBounds("2028-03-31", "month", -1), { startDay: "2028-02-01", endDay: "2028-02-29" });
  assert.deepEqual(periodBounds("2026-12-01", "day", -1), { startDay: "2026-11-30", endDay: "2026-11-30" });
});

test("one session and one memo cross 05:00, duration-only records retain no invented timestamp", () => {
  let state = save(fixture(), {
    id: "crossing", startedAt: "2026-11-29T04:40:00+09:00", endedAt: "2026-11-29T05:20:00+09:00",
  });
  state = save(state, { id: "manual", day: "2026-11-28", minutes: 40 });
  state = applyAction(state, { type: "session.memo", id: "crossing", memo: "다시 볼 예제" }, now);
  const before = dayStats(state, "2026-11-28", now);
  const after = dayStats(state, GOAL_START, now);
  assert.equal(before.seconds, 3600);
  assert.equal(after.seconds, 1200);
  assert.equal(after.sessions[0].memo, before.sessions.find((item) => item.id === "crossing")?.memo);
  assert.equal(state.sessions.length, 2);
  assert.equal(state.sessions.find((item) => item.id === "manual")?.startedAt, null);
  assert.deepEqual(cumulative(state, GOAL_START, now), [{ day: GOAL_START, actualSeconds: 1200, goalSeconds: 7200 }]);
  assert.equal(summary(state, "2026-11-28", GOAL_START, now).categorySeconds["stage-2"], 4800);
});

test("start, retry, stale concurrent switch and corrected stop target the intended session", () => {
  const start = { type: "timer.start", id: "first", subjectId: "accounting" };
  const t0 = "2026-12-01T04:40:00+09:00";
  const t1 = "2026-12-01T05:20:00+09:00";
  const t2 = "2026-12-01T05:50:00+09:00";
  let state = applyAction(fixture(), start, t0);
  assert.equal(applyAction(state, start, t1), state);
  assert.throws(() => applyAction(state, { ...start, id: "other" }, t1), StudyError);
  assert.throws(() => applyAction(state, { type: "session.memo", id: "first", memo: "running" }, t1), StudyError);
  assert.equal(dayStats(state, "2026-11-30", t1).seconds, 1200);
  assert.equal(dayStats(state, "2026-12-01", t1).seconds, 1200);

  const change = { type: "timer.switch", activeId: "first", id: "second", subjectId: "marketing" };
  state = applyAction(state, change, t1);
  assert.equal(state.sessions[0].endedAt, state.sessions[1].startedAt);
  assert.equal(applyAction(state, change, t2), state);
  assert.throws(() => applyAction(state, { ...change, id: "stale" }, t2), StudyError);
  assert.throws(() => applyAction(state, { type: "timer.stop", id: "first", endedAt: t2 }, now), StudyError);

  const stop = { type: "timer.stop", id: "second", endedAt: t2 };
  state = applyAction(state, stop, now);
  assert.equal(activeSession(state), undefined);
  assert.equal(applyAction(state, stop, now), state);
  const stats = dayStats(state, "2026-12-01", now);
  assert.equal(stats.subjectSeconds.accounting, 1200);
  assert.equal(stats.subjectSeconds.marketing, 1800);
});

test("intervals touching at 05:00 do not overlap; edits and duration-only deletions update totals", () => {
  let state = save(fixture(), { id: "one", startedAt: "2026-12-01T04:40:00+09:00", endedAt: "2026-12-01T05:00:00+09:00" });
  state = save(state, { id: "two", startedAt: "2026-12-01T05:00:00+09:00", endedAt: "2026-12-01T05:20:00+09:00" });
  assert.equal(dayStats(state, "2026-12-01", now).sessions.length, 1);
  assert.throws(() => save(state, { id: "two", startedAt: "2026-12-01T04:59:00+09:00", endedAt: "2026-12-01T05:30:00+09:00" }), StudyError);
  state = save(state, { id: "two", day: "2026-12-01", minutes: 30 });
  assert.equal(dayStats(state, "2026-12-01", now).seconds, 1800);
  state = applyAction(state, { type: "session.delete", id: "two" }, now);
  assert.equal(dayStats(state, "2026-12-01", now).seconds, 0);
  assert.throws(() => applyAction(state, { type: "subject.delete", id: "accounting" }, now), StudyError);
  assert.throws(() => applyAction(state, { type: "category.delete", id: "stage-2" }, now), StudyError);
});

test("dated goals preserve history; rest overlays are inclusive, retroactive and reversible", () => {
  const noon = "2026-11-30T12:00:00+09:00";
  let state = save(fixture(), { id: "holiday", day: "2026-11-30", minutes: 30 });
  state = applyAction(state, { type: "goal.set", day: "2026-12-01", minutes: 180 }, noon);
  assert.throws(() => applyAction(state, { type: "goal.set", day: GOAL_START, minutes: 35 }, noon), StudyError);
  const rest = { id: "trip", startDay: "2026-11-30", endDay: "2026-12-01", reason: "여행" };
  state = applyAction(state, { type: "rest.save", rest }, now);
  assert.equal(goalForDay(state, "2026-11-28"), 0);
  assert.equal(goalForDay(state, GOAL_START), 120);
  assert.equal(goalForDay(state, "2026-11-30"), 0);
  assert.equal(goalForDay(state, "2026-12-01"), 0);
  assert.equal(goalForDay(state, "2026-12-02"), 180);
  const graph = cumulative(state, "2026-12-15", now);
  assert.deepEqual(graph.map((day) => day.goalSeconds / 60), [120, 120, 120, 300]);
  assert.deepEqual(graph.map((day) => day.actualSeconds / 60), [0, 30, 30, 30]);
  state = applyAction(state, { type: "rest.save", rest: { ...rest, endDay: rest.startDay } }, now);
  assert.equal(goalForDay(state, "2026-12-01"), 180);
  state = applyAction(state, { type: "rest.delete", id: "trip" }, now);
  assert.equal(goalForDay(state, "2026-11-30"), 120);
});

test("invalid dates and unknown references cannot enter the stored state", () => {
  const state = fixture();
  assert.throws(() => save(state, { id: "bad-day", day: "2026-02-30", minutes: 2 }), StudyError);
  assert.throws(() => save(state, { id: "bad-instant", startedAt: "2026-02-30T00:00:00Z", endedAt: "2026-03-01T00:00:00Z" }), StudyError);
  assert.throws(() => save(state, { id: "bad-subject", subjectId: "missing", day: GOAL_START, minutes: 1 }), StudyError);
  assert.throws(() => save(state, { id: "bad-minutes", day: GOAL_START, minutes: -1 }), StudyError);
  assert.throws(() => save(state, { id: "future", day: "2027-01-01", minutes: 1 }), StudyError);
  assert.equal(state.sessions.length, 0);
});

function planned() {
  return applyAction(fixture(), { type: "plan.save", plan: {
    subjectId: "accounting", startDay: "2026-11-30",
    days: ["one", "two", "three", "four"].map((id) => ({ id, lessons: [{ id: id + "-lesson", title: id }] })),
  } }, now);
}

test("repeating a partially studied plan day keeps its lesson identity and moves pending days past rests", () => {
  const previousDate = "2026-12-01";
  const today = "2026-12-02";
  let state = save(planned(), { id: "partial", day: previousDate, minutes: 20, lessonId: "two-lesson" });
  state = applyAction(state, { type: "rest.save", rest: {
    id: "break", startDay: "2026-12-03", endDay: "2026-12-03", reason: "휴식",
  } }, now);
  const action = { type: "plan.day.repeat", subjectId: "accounting", planDayId: "two", fromDate: previousDate, toDate: today };
  const next = applyAction(state, action, now);
  assert.equal(next.sessions, state.sessions);
  assert.equal(goalForDay(next, previousDate), goalForDay(state, previousDate));
  const occurrences = schedulePlanPlacements(next, "accounting");
  assert.deepEqual(occurrences.map(({ id, date }) => [id, date]), [
    ["one", "2026-11-30"], ["two", previousDate], ["two", today], ["three", "2026-12-04"], ["four", "2026-12-05"],
  ]);
  assert.equal(occurrences[1].missed, true);
  assert.equal(occurrences[2].repeatedFrom, previousDate);
  assert.equal(occurrences[1].number, occurrences[2].number);
  assert.deepEqual(occurrences[1].lessons, occurrences[2].lessons);
  assert.equal(applyAction(next, action, "2026-12-03T05:00:00+09:00"), next);
  assert.throws(() => applyAction(state, action, "2026-12-02T04:59:59+09:00"), StudyError);
  const unmarked = applyAction(next, {
    type: "plan.day.missed", subjectId: "accounting", planDayId: "two", date: previousDate, missed: false,
  }, now);
  assert.equal(schedulePlanPlacements(unmarked, "accounting")[1].missed, false);
  assert.equal(schedulePlanPlacements(unmarked, "accounting")[2].repeatedFrom, previousDate);

  const edited = applyAction(next, { type: "plan.save", plan: next.plans[0] }, now);
  const resumed = save(edited, { id: "resumed", day: today, minutes: 15, lessonId: "two-lesson" });
  const deleted = applyAction(applyAction(resumed, { type: "session.delete", id: "partial" }, now),
    { type: "session.delete", id: "resumed" }, now);
  assert.equal(lessonSeconds(resumed, "two-lesson"), 35 * 60);
  assert.deepEqual(schedulePlanPlacements(deleted, "accounting").map(({ id, date }) => [id, date]),
    occurrences.map(({ id, date }) => [id, date]));
});

test("repeating after a longer gap archives elapsed pending slots and leaves started days on their original dates", () => {
  const state = save(planned(), { id: "started-three", day: "2026-12-02", minutes: 15, lessonId: "three-lesson" });
  const action = { type: "plan.day.repeat", subjectId: "accounting", planDayId: "one", fromDate: "2026-11-30", toDate: "2026-12-04" };
  const next = applyAction(state, action, "2026-12-04T13:00:00+09:00");
  const occurrences = schedulePlanPlacements(next, "accounting");
  assert.deepEqual(occurrences.filter((row) => row.rescheduled).map(({ id, date, missed }) => [id, date, missed]), [
    ["two", "2026-12-01", undefined], ["four", "2026-12-03", undefined],
  ]);
  assert.deepEqual(schedulePlan(next, "accounting").map(({ date }) => date),
    ["2026-11-30", "2026-12-05", "2026-12-02", "2026-12-06"]);
  assert.equal(next.sessions, state.sessions);
});

test("a missed mark keeps the current schedule and repeat rejects a date already fixed for that subject", () => {
  const original = planned();
  const mark = { type: "plan.day.missed", subjectId: "accounting", planDayId: "two", date: "2026-12-01", missed: true };
  const marked = applyAction(original, mark, now);
  assert.deepEqual(schedulePlan(marked, "accounting").map(({ date }) => date),
    schedulePlan(original, "accounting").map(({ date }) => date));
  assert.equal(schedulePlanPlacements(marked, "accounting")[1].missed, true);
  assert.equal(applyAction(marked, mark, now), marked);
  const plan = marked.plans[0];
  const withoutMarked = { ...plan, days: plan.days.filter((day) => day.id !== "two") };
  assert.throws(() => applyAction(marked, { type: "plan.save", plan: withoutMarked }, now), StudyError);
  const cleared = applyAction(marked, { ...mark, missed: false }, now);
  assert.equal(schedulePlanPlacements(cleared, "accounting")[1].missed, undefined);
  assert.equal(cleared.plans[0].days[1].placements, undefined);
  assert.doesNotThrow(() => applyAction(cleared, { type: "plan.save", plan: withoutMarked }, now));

  const repeat = { type: "plan.day.repeat", subjectId: "accounting", planDayId: "two", fromDate: "2026-12-01", toDate: "2026-12-02" };
  const started = save(marked, { id: "already-started", day: "2026-12-02", minutes: 15, lessonId: "three-lesson" });
  assert.throws(() => applyAction(started, repeat, now), StudyError);

  const planMoved = applyAction(marked, { type: "plan.save", plan: { ...plan, startDay: "2026-12-02" } }, now);
  assert.equal(schedulePlan(planMoved, "accounting")[0].date, "2026-12-02");
  assert.throws(() => applyAction(planMoved, repeat, now), StudyError);
});

test("empty plan days stay scheduled and can gain lessons after day-only study", () => {
  const days = Array.from({ length: 14 }, (_, i) => ({ id: `day-${i + 1}`, lessons: [] }));
  const plan = { subjectId: "accounting", startDay: "2026-11-30", days };
  let state = applyAction(fixture(), { type: "plan.save", plan }, now);
  assert.deepEqual(state.plans[0], plan);
  state = save(state, { id: "first-study", planDayId: "day-1", day: plan.startDay, minutes: 20 });
  state = applyAction(state, { type: "rest.save", rest: {
    id: "break", startDay: "2026-12-01", endDay: "2026-12-02", reason: "휴식",
  } }, now);
  const schedule = schedulePlan(state, plan.subjectId);
  assert.equal(schedule.length, 14);
  assert.equal(schedule[0].date, plan.startDay);
  assert.equal(schedule[1].date, "2026-12-03");
  assert.equal(schedule[13].date, "2026-12-15");
  assert.throws(() => applyAction(state, { type: "plan.save", plan: { ...plan, days: days.slice(1) } }, now), StudyError);

  const lesson = { id: "chapter-1", title: "1장" };
  state = applyAction(state, { type: "plan.save", plan: { ...plan, days: [
    { ...days[0], lessons: [lesson] }, ...days.slice(1),
  ] } }, now);
  assert.deepEqual(state.plans[0].days[0], { id: "day-1", lessons: [lesson], fixedDate: plan.startDay });
  assert.deepEqual(state.plans[0].days.slice(1), days.slice(1));
  assert.equal(state.sessions[0].planDayId, "day-1");
  assert.equal(state.sessions[0].lessonId, null);
  state = applyAction(state, { type: "session.assign", id: "first-study", lessonId: lesson.id }, now);
  assert.equal(lessonSeconds(state, lesson.id), 20 * 60);
});

test("a started plan day stays on its scheduled date while overlapping rest ranges can grow or shrink", () => {
  let state = planned();
  const dates = () => schedulePlan(state, "accounting").map((day) => day.date);
  // Actual study happened earlier than the scheduled plan day.
  state = save(state, { id: "started", lessonId: "one-lesson", day: "2026-11-29", minutes: 10 });
  const rest = { id: "trip", startDay: "2026-11-30", endDay: "2026-12-02", reason: "휴가" };
  state = applyAction(state, { type: "rest.save", rest }, now);
  state = applyAction(state, { type: "rest.save", rest: { ...rest, id: "extra", startDay: "2026-12-02", endDay: "2026-12-03" } }, now);
  assert.deepEqual(dates(), ["2026-11-30", "2026-12-04", "2026-12-05", "2026-12-06"]);
  state = applyAction(state, { type: "rest.delete", id: "extra" }, now);
  state = applyAction(state, { type: "rest.save", rest: { ...rest, endDay: rest.startDay } }, now);
  assert.deepEqual(dates(), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.equal(state.sessions[0].day, "2026-11-29");
  state = applyAction(state, { type: "session.assign", id: "started", lessonId: null }, now);
  assert.equal(dates()[0], "2026-12-01");
  assert.equal(state.sessions[0].planDayId, null);
});

test("switching activity starts a new interval and one second of assigned study counts", () => {
  const t0 = "2026-12-02T10:00:00+09:00";
  const t1 = "2026-12-02T10:00:01+09:00";
  let state = applyAction(planned(), {
    type: "timer.start", id: "a", subjectId: "accounting", activity: "lecture", lessonId: "one-lesson",
  }, t0);
  assert.equal(lessonSeconds(state, "one-lesson", t0), 0);
  assert.equal(lessonSeconds(state, "one-lesson", t1), 1);
  state = applyAction(state, {
    type: "timer.switch", activeId: "a", id: "b", subjectId: "accounting", activity: "review", lessonId: "one-lesson",
  }, t1);
  assert.equal(state.sessions[0].endedAt, state.sessions[1].startedAt);
  assert.throws(() => applyAction(state, {
    type: "timer.switch", activeId: "b", id: "c", subjectId: "marketing", lessonId: "one-lesson",
  }, now), StudyError);
  state = applyAction(state, { type: "timer.stop", id: "b", endedAt: "2026-12-02T10:12:01+09:00" }, now);
  assert.equal(lessonSeconds(state, "one-lesson"), 721);
  const plan = state.plans[0];
  assert.throws(() => applyAction(state, { type: "plan.save", plan: { ...plan, days: plan.days.slice(1) } }, now), StudyError);
  state = applyAction(state, { type: "session.assign", id: "b", lessonId: "two-lesson" }, now);
  assert.equal(lessonSeconds(state, "one-lesson"), 1);
  assert.equal(lessonSeconds(state, "two-lesson"), 720);
  assert.equal(state.sessions[1].activity, "review");
  assert.equal(state.sessions[1].planDayId, "two");
});

test("legacy account data can be read and edited without inventing an activity or losing existing metadata", () => {
  const original = fixture();
  const session = { id: "old", subjectId: "accounting", day: "2026-12-01", minutes: 15, startedAt: null, endedAt: null, memo: "정리" };
  const legacy = { categories: [{ id: "stage-2", name: "2단계" }], subjects: original.subjects, sessions: [session], goals: original.goals, rests: [] };
  let state = normalizeStudyState(legacy);
  assert.equal(state.groups[0].id, DEFAULT_GROUP_ID);
  assert.equal(state.categories[0].groupId, DEFAULT_GROUP_ID);
  assert.deepEqual(state.plans, []);
  assert.deepEqual(state.sessions[0], { ...session, mode: "main", activity: "unspecified", planDayId: null, lessonId: null });
  state = save(state, { ...session, mode: "side", activity: "review" });
  state = save(state, { ...session, minutes: 20 });
  assert.equal(state.sessions[0].mode, "side");
  assert.equal(state.sessions[0].activity, "review");
  assert.throws(() => save(state, { ...session, lessonId: "missing" }), StudyError);
});

test("side study cannot start, be entered or be reassigned with a plan link", () => {
  let state = planned();
  assert.throws(() => applyAction(state, {
    type: "timer.start", id: "wrong", subjectId: "accounting", mode: "side", planDayId: "one",
  }, now), StudyError);
  assert.throws(() => save(state, { id: "wrong", mode: "side", lessonId: "one-lesson", day: "2026-12-01", minutes: 8 }), StudyError);
  const entry = { id: "entry", day: "2026-12-01", minutes: 8 };
  state = save(state, { ...entry, lessonId: "one-lesson" });
  state = save(state, { ...entry, mode: "side" });
  assert.equal(state.sessions[0].planDayId, null);
  assert.equal(state.sessions[0].lessonId, null);
  assert.equal(state.plans[0].days[0].fixedDate, undefined);
  assert.throws(() => applyAction(state, { type: "session.assign", id: "entry", lessonId: "one-lesson" }, now), StudyError);
  assert.equal(lessonSeconds(state, "one-lesson"), 0);
});

test("an unlinked plan can be removed, and the calendar rejects only schedules exceeding the last supported date", () => {
  let state = planned();
  const original = state.plans[0];
  const finalDay = "9999-12-31";
  assert.throws(() => applyAction(state, { type: "plan.save", plan: { ...original, startDay: finalDay } }, now), StudyError);
  assert.throws(() => applyAction(state, { type: "rest.save", rest: {
    id: "through-end", startDay: original.startDay, endDay: finalDay, reason: "휴식",
  } }, now), StudyError);
  state = applyAction(state, { type: "plan.save", plan: { ...original, days: original.days.slice(0, 1), startDay: finalDay } }, now);
  assert.deepEqual(schedulePlan(state, "accounting").map(day => day.date), [finalDay]);
  state = applyAction(state, { type: "plan.save", plan: { ...original, days: [] } }, now);
  assert.deepEqual(state.plans, []);
  state = applyAction(state, { type: "subject.delete", id: original.subjectId }, now);
  assert.equal(state.subjects.some(s => s.id === original.subjectId), false);
});
