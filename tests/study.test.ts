import assert from "node:assert/strict";
import test from "node:test";
import { cumulative, dayStats, GOAL_START, goalForDay, periodBounds, studyDay, summary } from "../src/lib/analytics";
import { activeSession, applyAction, createInitialState, StudyError, type Session, type StudyState } from "../src/lib/study";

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
