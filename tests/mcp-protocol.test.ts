import assert from "node:assert/strict";
import test from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { withMcpAuth } from "mcp-handler";
import { createInitialState } from "../src/lib/study";
import type { getLessonHistory, getStudyPlan } from "../src/lib/mcp-plans";
import { createStudyMcpHandler } from "../src/server/mcp-server";
import { mcpAuthOptions, oauthIdentity } from "../src/server/mcp-auth";

test("authenticated MCP clients discover four read tools and can follow a calendar into their own journal", async t => {
  const config = { resource: "https://dev.studylog.example/mcp", issuer: "https://clerk.example", clientId: "test-client" };
  const state = createInitialState();
  state.subjects.push({ id: "subject", name: "조직행동론", categoryId: "stage-2", color: "#123456" });
  state.plans.push({ subjectId: "subject", startDay: "2026-11-29", days: [
    { id: "day1", lessons: [{ id: "lesson", title: "조직행동의 개념" }] },
    { id: "day2", lessons: [] },
  ] });
  state.sessions.push({ id: "session", subjectId: "subject", startedAt: null, endedAt: null,
    day: "2026-11-30", minutes: 23, memo: "시험 대비", mode: "side", activity: "unspecified" });
  const original = structuredClone(state);
  const reads: string[] = [];
  const server = createStudyMcpHandler(async id => {
    reads.push(id);
    return { version: 3, state: id === "user_A" ? state : createInitialState() };
  }, () => new Date("2026-11-30T06:24:00Z"));
  const handler = withMcpAuth(server, async (_, bearer) => {
    if (!bearer || !["A", "B", "noScope"].includes(bearer)) return undefined;
    return oauthIdentity({
      subject: bearer === "B" ? "user_B" : "user_A", scopes: bearer === "noScope" ? [] : ["profile"],
      revoked: false, expired: false, expiration: 4102444800, aud: [config.resource], clientId: config.clientId,
    }, bearer, config);
  }, mcpAuthOptions(config));
  const denied = await handler(new Request(config.resource, { method: "POST", headers: { authorization: "Bearer noScope" } }));
  assert.equal(denied.status, 403);
  assert.equal(reads.length, 0);
  async function connect(bearer: string) {
    const client = new Client({ name: "studylog-test", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(config.resource), {
      requestInit: { headers: { authorization: "Bearer " + bearer } },
      fetch: (url, init) => handler(new Request(url, init)),
    }));
    t.after(() => client.close());
    return client;
  }
  const a = await connect("A");
  const b = await connect("B");
  const { tools } = await a.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), ["explore_study", "get_lesson_history", "get_study_plan", "search_study_journal"]);
  assert.ok(tools.every(tool => tool.annotations?.readOnlyHint && tool.annotations.destructiveHint === false));
  const week = await a.callTool({ name: "get_study_plan", arguments: { period: "week", date: "2026-12-02" } });
  const { days } = week.structuredContent as ReturnType<typeof getStudyPlan>;
  assert.equal(days.length, 7);
  assert.equal(days[0].studyDay, "2026-11-30");
  assert.equal(days[0].plans[0].planDayNumber, 2);
  assert.equal(days[0].plans[0].lessons.length, 0);
  assert.equal(days[6].studyDay, "2026-12-06");
  const history = await a.callTool({ name: "get_lesson_history", arguments: { lessonId: "lesson" } });
  assert.equal((history.structuredContent as ReturnType<typeof getLessonHistory>).recordCount, 0);
  const journal = await a.callTool({ name: "search_study_journal", arguments: { planLink: "none", hasMemo: true } });
  assert.match(JSON.stringify(journal.structuredContent), /시험 대비/);
  assert.equal((await a.callTool({ name: "explore_study", arguments: { month: "2026-11" } })).isError, undefined);
  assert.equal((await a.callTool({ name: "get_study_plan", arguments: { startDay: "2026-01-01" } })).isError, true);
  assert.equal((await a.callTool({ name: "get_study_plan", arguments: { userId: "user_B" } })).isError, true);
  const other = await b.callTool({ name: "search_study_journal", arguments: {} });
  assert.doesNotMatch(JSON.stringify(other.structuredContent), /시험 대비|조직행동론/);
  assert.equal((await b.callTool({ name: "get_lesson_history", arguments: { lessonId: "lesson" } })).isError, true);
  assert.deepEqual(new Set(reads), new Set(["user_A", "user_B"]));
  assert.deepEqual(state, original);
});
