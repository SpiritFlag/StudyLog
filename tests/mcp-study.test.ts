import assert from "node:assert/strict";
import test from "node:test";
import { exploreStudy, searchStudyJournal } from "../src/lib/mcp-study";
import { createInitialState, type Session } from "../src/lib/study";

const day = "2026-12-02";
const now = new Date("2026-12-02T06:30:00+09:00");
const dateInput = { period: "day", date: day } as const;

function record(id: string, fields: Partial<Session>): Session {
  return { id, subjectId: "accounting", memo: "", day: null, minutes: null, startedAt: null, endedAt: null, ...fields };
}

function fixture() {
  const state = createInitialState();
  state.subjects = [
    { id: "accounting", name: "회계", color: "#d45030", categoryId: "stage-2" },
    { id: "math", name: "수학", color: "#40b050", categoryId: "stage-2" },
  ];
  state.plans = [{ subjectId: "accounting", startDay: day, days: [{ id: "p1", lessons: [{ id: "l1", title: "재무제표" }] }] }];
  state.sessions = [
    record("old", { day: "2026-10-01", minutes: 15, memo: "회계원리 메모" }),
    record("before", { startedAt: "2026-11-30T04:00:00+09:00", endedAt: "2026-11-30T05:00:00+09:00" }),
    record("crossing", { startedAt: "2026-12-02T04:50:00+09:00", endedAt: "2026-12-02T05:10:00+09:00", activity: "lecture", planDayId: "p1", lessonId: "l1", memo: "IFRS" }),
    record("manual", { day, minutes: 20, mode: "side", activity: "review", subjectId: "math" }),
    record("day-only", { day, minutes: 1, planDayId: "p1", memo: "분개 연습" }),
    record("running", { startedAt: "2026-12-02T06:00:00+09:00", activity: "review" }),
  ];
  return state;
}

test("explore_study compares the account target with all subjects and attributes live study to the selected subject", () => {
  const state = fixture();
  const scoped = exploreStudy(state, { ...dateInput, subject: "accounting" }, now);
  assert.deepEqual(scoped.account, { goalMinutes: 120, actualSeconds: 61 * 60, differenceSeconds: -59 * 60 });
  assert.equal(exploreStudy(state, { date: "2026-12-01" }, now).currentTimer, null);
  assert.equal(scoped.selection.actualSeconds, 41 * 60);
  assert.deepEqual(scoped.selection.byKindSeconds, { lecture: 600, review: 1800, unspecified: 60, side: 0 });
  assert.equal(scoped.bySubject.length, 1);
  assert.equal(scoped.bySubject[0].plannedDayCount, 1);
  assert.equal(scoped.bySubject[0].plannedLessonCount, 1);
  assert.equal(scoped.days[0].selectedActualSeconds, 41 * 60);
  assert.equal(scoped.currentTimer?.elapsedSeconds, 30 * 60);
  assert.equal(scoped.currentTimer?.sessionId, "running");
  assert.equal(scoped.asOf, now.toISOString());
  const all = exploreStudy(state, dateInput, now);
  assert.equal(all.selection.byKindSeconds.side, 20 * 60);
  assert.equal(all.bySubject.find(row => row.subjectId === "math")?.byKindSeconds.review, 0);
  state.rests.push({ id: "rest", startDay: day, endDay: day, reason: "시험 후" });
  assert.deepEqual(exploreStudy(state, dateInput, now).days[0], {
    day, accountGoalMinutes: 0, accountActualSeconds: 3660, selectedActualSeconds: 3660, isRest: true,
  });
});

test("explore_study counts a repeated plan day once per queried period", () => {
  const state = fixture();
  state.plans[0].days[0].placements = [
    { date: day, missed: true },
    { date: "2026-12-03", repeatedFrom: day },
  ];
  for (const period of [{ date: "2026-12-03" }, { startDay: day, endDay: "2026-12-03" }]) {
    const [accounting] = exploreStudy(state, { ...period, subject: "accounting" }, now).bySubject;
    assert.equal(accounting.plannedDayCount, 1);
    assert.equal(accounting.plannedLessonCount, 1);
  }
});

test("journal attributes a split record to both periods without duplicating the original and leaves manual timestamps empty", () => {
  const state = fixture();
  const today = searchStudyJournal(state, dateInput, now);
  assert.equal(today.total, 3);
  const crossing = today.items.find(row => row.sessionId === "crossing")!;
  assert.equal(crossing.fullSeconds, 1200);
  assert.equal(crossing.periodSeconds, 600);
  assert.equal(crossing.firstStudyDay, "2026-12-01");
  assert.equal(crossing.lastStudyDay, day);
  const manual = today.items.find(row => row.sessionId === "manual")!;
  assert.equal(manual.startedAt, null);
  assert.equal(manual.endedAt, null);
  assert.equal(manual.manualDay, day);
  assert.equal(manual.periodSeconds, 1200);
  const bothDays = searchStudyJournal(state, { period: "range", startDay: "2026-12-01", endDay: day, lessonId: "l1" }, now);
  assert.equal(bothDays.total, 1);
  assert.equal(bothDays.items[0].periodSeconds, 1200);
  const ending = searchStudyJournal(state, { period: "day", date: "2026-11-29" }, now);
  assert.equal(ending.items[0].lastStudyDay, "2026-11-29");
  assert.equal(searchStudyJournal(state, { period: "day", date: "2026-11-30" }, now).total, 0);
});

test("journal searches completed records across history, filters plan links and pages in stable newest-first order", () => {
  const state = fixture();
  const page1 = searchStudyJournal(state, { hasMemo: true, limit: 2 }, now);
  assert.equal(page1.period, null);
  assert.deepEqual(page1.items.map(row => row.sessionId), ["crossing", "day-only"]);
  assert.equal(page1.total, 3);
  assert.equal(page1.nextOffset, 2);
  const page2 = searchStudyJournal(state, { hasMemo: true, limit: 2, offset: page1.nextOffset! }, now);
  assert.deepEqual(page2.items.map(row => row.sessionId), ["old"]);
  assert.equal(page2.nextOffset, null);
  for (const query of ["ifrs", "재무제표"]) {
    const search = searchStudyJournal(state, { query, planLink: "lesson" }, now);
    assert.deepEqual(search.items.map(row => row.sessionId), ["crossing"]);
    assert.equal(search.items[0].lessonTitle, "재무제표");
  }
  assert.deepEqual(searchStudyJournal(state, { planLink: "day_only" }, now).items.map(row => row.sessionId), ["day-only"]);
  const side = searchStudyJournal(state, { query: "수학", mode: "side", activity: "review", hasMemo: false, planLink: "none" }, now);
  assert.deepEqual(side.items.map(row => row.sessionId), ["manual"]);
  assert.deepEqual(searchStudyJournal(state, { mode: "main", activity: "review" }, now).items, []);
});
