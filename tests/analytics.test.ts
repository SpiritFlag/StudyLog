import assert from "node:assert/strict";
import test from "node:test";
import { dayStats, inStudyGroup, leadingSubject, recordOrder, subjectHistory } from "../src/lib/analytics";
import { createInitialState, DEFAULT_GROUP_ID, type Session } from "../src/lib/study";

const day = "2026-12-02";
function row(id: string, fields: Partial<Session> = {}): Session {
  return { id, subjectId: "accounting", startedAt: null, endedAt: null, day, minutes: 1, memo: "", ...fields };
}

test("group heatmap uses longest subject including side sessions and day total across activities", () => {
  const state = createInitialState();
  state.groups.push({ id: "other-group", name: "다른 목표" });
  state.categories.push({ id: "other-stage", name: "다른 단계", groupId: "other-group" });
  for (const id of ["accounting", "behavior", "other"]) {
    state.subjects.push({ id, categoryId: id === "other" ? "other-stage" : "stage-2", name: id, color: "#123456" });
  }
  state.sessions = [
    row("lecture", { activity: "lecture", minutes: 37 }),
    row("review", { activity: "review", minutes: 12 }),
    row("legacy"),
    row("side", { subjectId: "behavior", activity: "review", mode: "side", minutes: 51 }),
    row("outside", { subjectId: "other", minutes: 150 }),
  ];
  const scope = inStudyGroup(state, DEFAULT_GROUP_ID);
  const stats = dayStats(scope, day);
  assert.equal(stats.seconds, 101 * 60);
  assert.equal(leadingSubject(scope, stats)?.id, "behavior");
  assert.deepEqual(stats.subjectActivities.accounting, { lecture: 37 * 60, review: 12 * 60, unspecified: 60 });
  assert.equal(stats.subjectActivities.behavior.review, 51 * 60);
  assert.deepEqual(stats.studyKindSeconds, { lecture: 37 * 60, review: 12 * 60, side: 51 * 60, unspecified: 60 });
  assert.equal(stats.subjectSeconds.other, undefined);
  assert.equal(leadingSubject(scope, dayStats(scope, "2026-12-03")), undefined);
  state.sessions[3].minutes = 50;
  assert.equal(leadingSubject(scope, dayStats(scope, day))?.id, "accounting");
});

test("actual study days exclude side-only dates and keep side records separate even on a main day", () => {
  const rows = [
    row("earlier-side", { day: "2026-11-29", mode: "side", planDayId: "plan-day-5" }),
    row("day-one", { day: "2026-11-30", planDayId: "plan-day-5" }),
    row("only-side", { day: "2026-12-01", mode: "side" }),
    row("manual-main"),
    row("same-day-side", { mode: "side" }),
    row("timed", { day: null, minutes: null, startedAt: "2026-12-03T04:50:00+09:00", endedAt: "2026-12-03T05:05:00+09:00" }),
    row("active", { day: null, minutes: null, startedAt: "2026-12-03T10:00:00+09:00" }),
  ];
  const main = subjectHistory(rows, "accounting", "main");
  assert.deepEqual(main.map((r) => [r.day, r.number, r.seconds]), [
    ["2026-11-30", 1, 60], [day, 2, 660], ["2026-12-03", 3, 300],
  ]);
  assert.deepEqual(main[1].sessions.map((s) => s.id), ["timed", "manual-main"]);
  const side = subjectHistory(rows, "accounting", "side");
  assert.deepEqual(side.map((r) => r.number), [null, null, null]);
  assert.deepEqual(side.flatMap((r) => r.sessions.map((s) => s.id)), ["earlier-side", "only-side", "same-day-side"]);
  const atNine = row("morning", { startedAt: "2026-12-02T09:00:00+09:00" });
  assert.deepEqual([rows[3], rows[5], atNine].sort(recordOrder).map((s) => s.id), ["morning", "timed", "manual-main"]);
});
