import { GOAL_START, isDay, studyDay } from "./dates";

export { GOAL_START } from "./dates";

export interface Category { id: string; name: string }
export interface Subject { id: string; categoryId: string; name: string; color: string }
export interface Session {
  id: string;
  subjectId: string;
  startedAt: string | null;
  endedAt: string | null;
  day: string | null;
  minutes: number | null;
  memo: string;
}
export interface Goal { day: string; minutes: number }
export interface Rest { id: string; startDay: string; endDay: string; reason: string }
export interface StudyState {
  categories: Category[];
  subjects: Subject[];
  sessions: Session[];
  goals: Goal[];
  rests: Rest[];
}

export type StudyAction =
  | ({ type: "category.save" } & Category)
  | { type: "category.delete"; id: string }
  | ({ type: "subject.save" } & Subject)
  | { type: "subject.delete"; id: string }
  | { type: "timer.start"; id: string; subjectId: string }
  | { type: "timer.switch"; id: string; subjectId: string; activeId: string }
  | { type: "timer.stop"; id: string; endedAt: string }
  | { type: "session.save"; session: Session }
  | { type: "session.delete"; id: string }
  | { type: "session.memo"; id: string; memo: string }
  | ({ type: "goal.set" } & Goal)
  | { type: "rest.save"; rest: Rest }
  | { type: "rest.delete"; id: string };

export class StudyError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = "StudyError";
  }
}

export function createInitialState(): StudyState {
  return { categories: [{ id: "stage-2", name: "2단계" }], subjects: [], sessions: [], goals: [{ day: GOAL_START, minutes: 120 }], rests: [] };
}

export function activeSession(state: StudyState) {
  return state.sessions.find((item) => item.startedAt !== null && item.endedAt === null);
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new StudyError("입력 형식을 확인해 줘.");
  }
  return value as Record<string, unknown>;
}

function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(value)) {
    throw new StudyError("항목 식별자가 올바르지 않아.");
  }
  return value;
}

function requiredText(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) throw new StudyError(field + "을(를) 입력해 줘.");
  return value.trim();
}

function memoText(value: unknown): string {
  if (typeof value !== "string") throw new StudyError("메모는 글로 입력해 줘.");
  return value;
}

function dayValue(value: unknown): string {
  if (!isDay(value)) throw new StudyError("유효한 날짜를 입력해 줘.");
  return value;
}

function minuteValue(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1 || value > 1440) {
    throw new StudyError("시간은 1분부터 24시간까지 분 단위로 입력해 줘.");
  }
  return value;
}

function timestamp(value: unknown): string {
  if (typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) ||
      !isDay(value.slice(0, 10)) || !Number.isFinite(Date.parse(value))) {
    throw new StudyError("시간대가 포함된 올바른 시각을 입력해 줘.");
  }
  return new Date(value).toISOString();
}

function upsert<T extends { id: string }>(rows: T[], row: T): T[] {
  return rows.some((item) => item.id === row.id)
    ? rows.map((item) => item.id === row.id ? row : item)
    : [...rows, row];
}

function verifySubject(state: StudyState, subjectId: string) {
  if (!state.subjects.some((item) => item.id === subjectId)) throw new StudyError("과목을 찾을 수 없어.", 404);
}

function ensureNoOverlap(sessions: Session[], session: Session) {
  if (!session.startedAt) return;
  const start = Date.parse(session.startedAt);
  const end = session.endedAt ? Date.parse(session.endedAt) : Infinity;
  const overlaps = sessions.some((other) => {
    if (session.id === other.id || !other.startedAt) return false;
    const otherStart = Date.parse(other.startedAt);
    const otherEnd = other.endedAt ? Date.parse(other.endedAt) : Infinity;
    return start < otherEnd && otherStart < end;
  });
  if (overlaps) throw new StudyError("같은 시간대에 다른 공부 기록이 있어. 시각을 확인해 줘.", 409);
}

function completedSession(state: StudyState, id: string): Session {
  const session = state.sessions.find((item) => item.id === id);
  if (!session) throw new StudyError("공부 기록을 찾을 수 없어.", 404);
  if (session.startedAt && !session.endedAt) throw new StudyError("공부를 종료한 뒤 기록을 수정할 수 있어.", 409);
  return session;
}

// Validate even typed clients at the server boundary. Every transition returns a new state or throws.
export function applyAction(state: StudyState, input: unknown, clock: string | Date = new Date()): StudyState {
  const action = object(input);
  const now = new Date(clock);
  const instant = now.toISOString();
  const today = studyDay(now);
  switch (action.type) {
    case "category.save": {
      const row = { id: identifier(action.id), name: requiredText(action.name, "카테고리 이름") };
      return { ...state, categories: upsert(state.categories, row) };
    }
    case "category.delete": {
      const id = identifier(action.id);
      if (state.subjects.some((item) => item.categoryId === id)) {
        throw new StudyError("카테고리에 과목이 남아 있어. 과목을 옮긴 뒤 삭제해 줘.", 409);
      }
      return { ...state, categories: state.categories.filter((item) => item.id !== id) };
    }
    case "subject.save": {
      const id = identifier(action.id);
      const categoryId = identifier(action.categoryId);
      const name = requiredText(action.name, "과목 이름");
      if (!state.categories.some((item) => item.id === categoryId)) throw new StudyError("카테고리를 찾을 수 없어.", 404);
      if (typeof action.color !== "string" || !/^#[0-9a-f]{6}$/i.test(action.color)) throw new StudyError("과목 색을 선택해 줘.");
      return { ...state, subjects: upsert(state.subjects, { id, categoryId, name, color: action.color }) };
    }
    case "subject.delete": {
      const id = identifier(action.id);
      if (state.sessions.some((item) => item.subjectId === id)) {
        throw new StudyError("공부 기록이 연결된 과목은 삭제할 수 없어.", 409);
      }
      return { ...state, subjects: state.subjects.filter((item) => item.id !== id) };
    }
    case "timer.start":
    case "timer.switch": {
      const id = identifier(action.id);
      const subjectId = identifier(action.subjectId);
      verifySubject(state, subjectId);
      const current = activeSession(state);
      if (current && current.id === id && current.subjectId === subjectId) return state;
      if (state.sessions.some((item) => item.id === id)) throw new StudyError("이미 사용한 기록 식별자야.", 409);

      let sessions = state.sessions;
      if (action.type === "timer.switch") {
        if (!current || current.id !== identifier(action.activeId)) {
          throw new StudyError("진행 중인 공부가 변경됐어. 다시 확인해 줘.", 409);
        }
        if (current.subjectId === subjectId) throw new StudyError("이미 공부 중인 과목이야.", 409);
        if (current.startedAt! >= instant) throw new StudyError("공부 시작 직후야. 잠시 후 전환해 줘.", 409);
        sessions = upsert(sessions, { ...current, endedAt: instant });
      } else if (current) {
        throw new StudyError("이미 진행 중인 공부가 있어. 과목 전환을 이용해 줘.", 409);
      }
      const session: Session = { id, subjectId, startedAt: instant, endedAt: null, day: null, minutes: null, memo: "" };
      ensureNoOverlap(sessions, session);
      return { ...state, sessions: [...sessions, session] };
    }
    case "timer.stop": {
      const id = identifier(action.id);
      const endedAt = timestamp(action.endedAt);
      const session = state.sessions.find((item) => item.id === id);
      if (session?.startedAt && session.endedAt === endedAt) return state;
      if (!session?.startedAt || session.endedAt) throw new StudyError("해당 공부는 진행 중이 아니야.", 409);
      if (endedAt <= session.startedAt || endedAt > instant) throw new StudyError("종료 시각은 시작 이후, 현재 시각 이하여야 해.");
      return { ...state, sessions: upsert(state.sessions, { ...session, endedAt }) };
    }
    case "session.save": {
      const value = object(action.session);
      const id = identifier(value.id);
      const subjectId = identifier(value.subjectId);
      verifySubject(state, subjectId);
      if (state.sessions.some((item) => item.id === id)) completedSession(state, id);
      const memo = memoText(value.memo);
      let session: Session;
      if (value.startedAt === null && value.endedAt === null) {
        const day = dayValue(value.day);
        if (day > today) throw new StudyError("미래 학습일에는 공부 기록을 넣을 수 없어.");
        session = { id, subjectId, day, minutes: minuteValue(value.minutes), startedAt: null, endedAt: null, memo };
      } else {
        if (value.day !== null || value.minutes !== null) throw new StudyError("시각 입력과 총시간 입력 중 한 가지를 선택해 줘.");
        const startedAt = timestamp(value.startedAt);
        const endedAt = timestamp(value.endedAt);
        if (endedAt <= startedAt || endedAt > instant) throw new StudyError("공부 시작·종료 시각을 확인해 줘.");
        session = { id, subjectId, startedAt, endedAt, day: null, minutes: null, memo };
        ensureNoOverlap(state.sessions, session);
      }
      return { ...state, sessions: upsert(state.sessions, session) };
    }
    case "session.delete": {
      const id = identifier(action.id);
      if (!state.sessions.some((item) => item.id === id)) return state;
      completedSession(state, id);
      return { ...state, sessions: state.sessions.filter((item) => item.id !== id) };
    }
    case "session.memo": {
      const session = completedSession(state, identifier(action.id));
      return { ...state, sessions: upsert(state.sessions, { ...session, memo: memoText(action.memo) }) };
    }
    case "goal.set": {
      const day = dayValue(action.day);
      const minutes = minuteValue(action.minutes);
      if (state.goals.some((goal) => goal.day === day && goal.minutes === minutes)) return state;
      if (day < GOAL_START || day < today) throw new StudyError("목표 변경은 오늘 또는 이후 학습일부터 적용할 수 있어.");
      const goals = [...state.goals.filter((item) => item.day !== day), { day, minutes }];
      return { ...state, goals: goals.sort((a, b) => a.day.localeCompare(b.day)) };
    }
    case "rest.save": {
      const value = object(action.rest);
      const id = identifier(value.id);
      const startDay = dayValue(value.startDay);
      const endDay = dayValue(value.endDay);
      if (startDay > endDay) throw new StudyError("휴식 종료일은 시작일과 같거나 그 이후여야 해.");
      const reason = requiredText(value.reason, "휴식 사유");
      return { ...state, rests: upsert(state.rests, { id, startDay, endDay, reason }) };
    }
    case "rest.delete": {
      const id = identifier(action.id);
      return { ...state, rests: state.rests.filter((item) => item.id !== id) };
    }
    default: throw new StudyError("지원하지 않는 작업이야.");
  }
}
