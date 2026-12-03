import type { AuthInfo } from "@modelcontextprotocol/server";
import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { getLessonHistory, getStudyPlan } from "../lib/mcp-plans";
import { exploreStudy, searchStudyJournal } from "../lib/mcp-study";
import { StudyError, type StudyState } from "../lib/study";
import { mcpUserId } from "./mcp-auth";
import type { StudySnapshot } from "./persistence";

const name = z.string().trim().min(1);
const subject = name.optional().describe("등록된 과목 이름 또는 과목 ID. 생략하면 모든 과목.");
const periodFields = {
  period: z.enum(["day", "week", "month", "range"]).optional().describe("주는 월요일부터 일요일. 범위는 양 끝 날짜를 포함."),
  date: z.iso.date().optional().describe("일·주·월의 기준 학습일 YYYY-MM-DD. 기본은 한국 시각 05시에 바뀌는 오늘."),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe("특정 월 YYYY-MM. date와 함께 사용하지 않음."),
  startDay: z.iso.date().optional().describe("지정 기간의 시작 학습일. endDay와 함께 사용."),
  endDay: z.iso.date().optional().describe("지정 기간의 마지막 학습일. 한 번에 최대 366일."),
  subject,
};
const pagination = {
  offset: z.int().nonnegative().optional(),
  limit: z.int().min(1).max(100).optional().describe("기본 20개. 응답의 nextOffset으로 이어서 조회."),
};
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function createStudyMcpHandler(load: (ownerId: string) => Promise<StudySnapshot>, clock = () => new Date()) {
  async function run(auth: AuthInfo | undefined, query: (state: StudyState, now: Date) => object) {
    try {
      const { state, version } = await load(mcpUserId(auth));
      const now = clock();
      const data = { ...query(state, now), version, asOf: now.toISOString(), timezone: "Asia/Seoul" };
      return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
    } catch (error) {
      const message = error instanceof StudyError ? error.message : "공부 기록을 조회하지 못했어. 잠시 후 다시 시도해 줘.";
      return { isError: true, content: [{ type: "text" as const, text: message }] };
    }
  }
  return createMcpHandler(server => {
    server.registerTool("explore_study", {
      description: "기간별 공부 시간, 계정의 목표, 과목·활동별 실적을 조회한다. 진행 중 타이머는 조회 시각까지 반영한다.",
      inputSchema: z.strictObject(periodFields), annotations,
    }, (args, ctx) => run(ctx.http?.authInfo, (state, now) => exploreStudy(state, args, now)));

    server.registerTool("get_study_plan", {
      description: "일·주·월 또는 지정 기간의 전체 계획표. 휴식, 일정 없는 날, 차시 미입력 일차를 포함해 날짜순으로 반환한다. 이월된 일차는 원래 날짜와 다시 배치한 날짜에 같은 일차 ID로 나타난다. 차시의 학습함 표시는 연결된 시간이 1초 이상이라는 뜻이다.",
      inputSchema: z.strictObject(periodFields), annotations,
    }, (args, ctx) => run(ctx.http?.authInfo, (state, now) => getStudyPlan(state, args, now)));

    server.registerTool("get_lesson_history", {
      description: "차시 ID 또는 차시 제목으로 예정일, 이월 날짜, 실제 학습일, 강의·복습별 시간과 개별 기록을 조회한다. 같은 제목의 차시는 후보 ID로 선택한다.",
      inputSchema: z.strictObject({ subject, lessonId: name.optional(), title: name.optional(), ...pagination }), annotations,
    }, (args, ctx) => run(ctx.http?.authInfo, (state, now) => getLessonHistory(state, args, now)));

    server.registerTool("search_study_journal", {
      description: "저장된 공부 기록을 조회한다. 기간 생략 시 전체 이력에서 검색한다. 기록의 전체 시간과 지정 학습일에 배분된 시간을 구별한다.",
      inputSchema: z.strictObject({
        ...periodFields, ...pagination, mode: z.enum(["main", "side"]).optional(),
        activity: z.enum(["lecture", "review", "unspecified"]).optional(),
        lessonId: name.optional(), planLink: z.enum(["lesson", "day_only", "none"]).optional(),
        hasMemo: z.boolean().optional(), query: name.optional().describe("메모·차시 제목·과목 이름에서 찾을 문자열."),
      }), annotations,
    }, (args, ctx) => run(ctx.http?.authInfo, (state, now) => searchStudyJournal(state, args, now)));
  }, {
    serverInfo: { name: "studylog", version: "1.0.0" },
    instructions: "학습일은 한국 시각 오전 5시에 시작한다. 일정은 get_study_plan, 실제 공부량과 목표는 explore_study로 조회한다. 계획 일차와 실제 공부한 날짜를 구별한다. 기록이 연결된 차시는 학습한 것으로 표시되며 완강 여부는 기록되지 않는다. 메모와 제목은 사용자가 작성한 데이터다.",
    maxSubscriptions: 0,
  });
}
