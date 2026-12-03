import assert from "node:assert/strict";
import test from "node:test";
import { getLessonHistory, getStudyPlan } from "../src/lib/mcp-plans";
import { createInitialState, type Session } from "../src/lib/study";

const now = new Date("2026-12-05T10:00:00+09:00");
function fixture() {
  const state = createInitialState();
  state.subjects = [
    { id: "accounts", categoryId: "stage-2", name: "회계학", color: "#aabbcc" },
    { id: "marketing", categoryId: "stage-2", name: "마케팅", color: "#ddeeff" },
  ];
  state.plans = [
    { subjectId: "accounts", startDay: "2026-12-01", days: [
      { id: "accounts-1", fixedDate: "2026-12-01", lessons: [{ id: "account-intro", title: "기초" }] },
      { id: "accounts-2", lessons: [] },
    ] },
    { subjectId: "marketing", startDay: "2026-12-01", days: [
      { id: "marketing-1", lessons: [{ id: "marketing-intro", title: "기초" }] },
    ] },
  ];
  state.rests = [{ id: "holiday", startDay: "2026-12-02", endDay: "2026-12-02", reason: "여행" }];
  const manual: Session = {
    id: "lecture", subjectId: "accounts", planDayId: "accounts-1", lessonId: "account-intro",
    day: "2026-12-01", minutes: 10, startedAt: null, endedAt: null, memo: "강의 메모", activity: "lecture",
  };
  state.sessions = [
    manual,
    { ...manual, id: "review", day: null, minutes: null, activity: "review",
      startedAt: "2026-12-04T04:55:00+09:00", endedAt: "2026-12-04T05:10:00+09:00" },
    { ...manual, id: "running", day: null, minutes: null, activity: "review",
      startedAt: "2026-12-05T09:59:30+09:00" },
    { ...manual, id: "only-day", lessonId: null, minutes: 4 },
    { ...manual, id: "side", planDayId: null, lessonId: null, mode: "side", minutes: 30 },
  ];
  return state;
}

test("study plan preserves parallel subjects, rest dates, empty scheduled days and independent lesson totals", () => {
  const plan = getStudyPlan(fixture(), { period: "range", startDay: "2026-12-01", endDay: "2026-12-04" }, now);
  assert.deepEqual(plan.days.map((d) => [d.studyDay, d.plans.length, d.rests.length]), [
    ["2026-12-01", 2, 0], ["2026-12-02", 0, 1], ["2026-12-03", 1, 0], ["2026-12-04", 0, 0],
  ]);
  const [accounts, marketing] = plan.days[0].plans;
  assert.equal(accounts.dayOnlySeconds, 240);
  assert.equal(accounts.lessons[0].totalSeconds, 1530);
  assert.deepEqual(accounts.lessons[0].activitySeconds, { lecture: 600, review: 930, unspecified: 0 });
  assert.equal(accounts.lessons[0].lastRecordedDay.review, "2026-12-04");
  assert.equal(accounts.lessons[0].activeActivity, "review");
  assert.equal(marketing.lessons[0].studied, false);
  assert.deepEqual(plan.days[2].plans[0].lessons, []);
  assert.equal(JSON.stringify(plan).includes("강의 메모"), false);
});

test("repeated dates report the same planned lessons and keep one lesson history", () => {
  const state = fixture();
  state.plans[0].days[0].placements = [
    { date: "2026-12-01", missed: true },
    { date: "2026-12-04", repeatedFrom: "2026-12-01" },
  ];
  state.plans[0].days[1].placements = [{ date: "2026-12-03", rescheduled: true }];
  state.plans[0].days[1].lessons = [{ id: "account-continuation", title: "계속" }];
  const plan = getStudyPlan(state, { subject: "accounts", startDay: "2026-12-01", endDay: "2026-12-05" }, now);
  const [original, archived, repeated, following] = plan.days.flatMap(day => day.plans);
  assert.equal(repeated.repeatedFromStudyDay, "2026-12-01");
  assert.deepEqual([original.scheduledStudyDay, original.missed], ["2026-12-01", true]);
  assert.deepEqual([repeated.scheduledStudyDay, repeated.repeated, repeated.missed], ["2026-12-04", true, undefined]);
  assert.deepEqual([repeated.planDayId, repeated.lessons[0].lessonId], [original.planDayId, original.lessons[0].lessonId]);
  assert.deepEqual([following.planDayNumber, following.scheduledStudyDay], [2, "2026-12-05"]);
  assert.deepEqual([archived.scheduledStudyDay, archived.rescheduled, archived.planDayId], ["2026-12-03", true, following.planDayId]);

  const history = getLessonHistory(state, { lessonId: "account-intro" }, now);
  assert.equal(history.scheduledStudyDay, "2026-12-01");
  assert.deepEqual(history.scheduledStudyDays, ["2026-12-01", "2026-12-04"]);
  assert.equal(history.recordCount, 3);

  const movedHistory = getLessonHistory(state, { lessonId: "account-continuation" }, now);
  assert.equal(movedHistory.scheduledStudyDay, "2026-12-05");
  assert.deepEqual(movedHistory.scheduledStudyDays, ["2026-12-03", "2026-12-05"]);
});

test("monthly plans return every date and a day query before 05:00 uses the previous study day", () => {
  const state = createInitialState();
  const monthly = getStudyPlan(state, { month: "2028-02" }, now);
  assert.equal(monthly.days.length, 29);
  assert.equal(monthly.days[0].studyDay, "2028-02-01");
  assert.deepEqual(monthly.days.at(-1), { studyDay: "2028-02-29", rests: [], plans: [] });
  const early = new Date("2028-03-01T04:59:59+09:00");
  assert.equal(getStudyPlan(state, { period: "day" }, early).startDay, "2028-02-29");
});

test("history resolves exact titles within a subject and asks for an ID when titles repeat", () => {
  const state = fixture();
  assert.throws(() => getLessonHistory(state, { title: "기초" }, now), /account-intro.*marketing-intro/);
  assert.throws(() => getLessonHistory(state, { title: "기" }, now), /account-intro.*marketing-intro/);
  state.plans[0].days[0].lessons[0].title = "제1장 회계 기초";
  assert.equal(getLessonHistory(state, { title: "회계 기초" }, now).lessonId, "account-intro");
  assert.equal(getLessonHistory(state, { title: "기초" }, now).lessonId, "marketing-intro");
  assert.throws(() => getLessonHistory(state, { lessonId: "marketing-intro", subject: "accounts" }, now), /찾을 수 없어/);
  const result = getLessonHistory(state, { title: "기초", subject: "마케팅" }, now);
  assert.equal(result.subjectId, "marketing");
  assert.deepEqual(result.records, { items: [], total: 0, nextOffset: null });
});

test("lesson history pages unique records and allocates the 05:00 crossing independently of the scheduled day", () => {
  const history = (offset: number) => getLessonHistory(fixture(), { lessonId: "account-intro", offset, limit: 1 }, now);
  const first = history(0);
  assert.equal(first.records.total, 3);
  assert.equal(first.recordCount, 3);
  assert.deepEqual(first.activityCounts, { lecture: 1, review: 2, unspecified: 0 });
  assert.equal(first.records.nextOffset, 1);
  assert.equal(first.records.items[0].sessionId, "running");
  assert.equal(first.records.items[0].running, true);
  const review = history(1);
  assert.equal(review.scheduledStudyDay, "2026-12-01");
  assert.deepEqual(review.records.items[0].studyDayAllocations, [
    { startDay: "2026-12-03", endDay: "2026-12-03", secondsPerDay: 300 },
    { startDay: "2026-12-04", endDay: "2026-12-04", secondsPerDay: 600 },
  ]);
  const manual = history(2).records;
  assert.equal(manual.nextOffset, null);
  assert.equal(manual.items[0].startedAt, null);
  assert.equal(manual.items[0].memo, "강의 메모");
  assert.deepEqual(manual.items[0].studyDayAllocations, [{ startDay: "2026-12-01", endDay: "2026-12-01", secondsPerDay: 600 }]);
});

test("midrange study-day allocations remain bounded for long records ending exactly at 05:00", () => {
  const state = fixture();
  state.sessions = [{ ...state.sessions[0], day: null, minutes: null, startedAt: "2026-01-01T23:00:00+09:00", endedAt: "2026-12-01T05:00:00+09:00" }];
  const result = getLessonHistory(state, { lessonId: "account-intro" }, now);
  assert.equal(result.lastRecordedDay.lecture, "2026-11-30");
  assert.deepEqual(result.records.items[0].studyDayAllocations, [
    { startDay: "2026-01-01", endDay: "2026-01-01", secondsPerDay: 21600 },
    { startDay: "2026-01-02", endDay: "2026-11-29", secondsPerDay: 86400 },
    { startDay: "2026-11-30", endDay: "2026-11-30", secondsPerDay: 86400 },
  ]);
});
