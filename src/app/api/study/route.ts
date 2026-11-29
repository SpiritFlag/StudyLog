import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { applyAction, StudyError } from "../../../lib/study";
import { hasClerkKeys, useLocalStudyDatabase } from "../../../server/config";
import { readStudy, saveStudy } from "../../../server/persistence";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

class RequestError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function isLoopbackHost(host: string | null) {
  return host !== null && /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
}

function checkOrigin(request: Request) {
  const origin = request.headers.get("origin");
  if (origin !== null && (!URL.canParse(origin) || new URL(origin).host !== request.headers.get("host"))) {
    throw new RequestError(403, "같은 사이트에서 다시 시도해 주세요.");
  }
}

async function account(request: Request) {
  if (useLocalStudyDatabase()) {
    const forwardedHost = request.headers.get("x-forwarded-host");
    if (!isLoopbackHost(new URL(request.url).host) || !isLoopbackHost(request.headers.get("host")) ||
        (forwardedHost !== null && !isLoopbackHost(forwardedHost))) {
      throw new RequestError(403, "로컬 모드는 이 컴퓨터의 localhost에서 열어 주세요.");
    }
    checkOrigin(request);
    return "local";
  }
  if (!hasClerkKeys() || !process.env.DATABASE_URL) {
    throw new RequestError(503, "Clerk 인증과 데이터베이스 연결 설정을 확인해 주세요.");
  }
  const { userId } = await auth();
  if (!userId) throw new RequestError(401, "로그인한 뒤 공부 기록을 열어 주세요.");
  return userId;
}

function respondToError(error: unknown) {
  if (error instanceof StudyError || error instanceof RequestError) {
    return json({ error: error.message }, error.status);
  }
  console.error("StudyLog storage request failed", error instanceof Error ? error.name : "UnknownError");
  return json({ error: "기록 저장소에 연결하지 못했어요. 잠시 후 다시 시도해 주세요." }, 503);
}

export async function GET(request: Request) {
  try {
    return json(await readStudy(await account(request)));
  } catch (error) {
    return respondToError(error);
  }
}

async function command(request: Request) {
  checkOrigin(request);
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new RequestError(415, "JSON 형식으로 요청해 주세요.");
  }
  const body: unknown = await request.json().catch(() => null);
  if (typeof body !== "object" || body === null ||
      !("version" in body) || typeof body.version !== "number" ||
      !Number.isSafeInteger(body.version) || body.version < 0 || !("action" in body)) {
    throw new RequestError(400, "요청한 공부 기록을 확인해 주세요.");
  }
  return { version: body.version, action: body.action };
}

const conflict = "다른 기기에서 기록이 바뀌었어요. 최신 내용을 확인하고 다시 시도해 주세요.";

export async function POST(request: Request) {
  try {
    const ownerId = await account(request);
    const { version, action } = await command(request);
    const snapshot = await readStudy(ownerId);
    if (version !== snapshot.version) return json({ ...snapshot, error: conflict }, 409);
    const state = applyAction(snapshot.state, action);
    if (await saveStudy(ownerId, version, state)) return json({ version: version + 1, state });
    return json({ ...await readStudy(ownerId), error: conflict }, 409);
  } catch (error) {
    return respondToError(error);
  }
}
