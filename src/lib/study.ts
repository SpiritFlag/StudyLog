import { GOAL_START, isDay, studyDay } from "./dates";
import { schedulePlan, schedulePlanPlacements } from "./plans";

export { GOAL_START } from "./dates";

export const DEFAULT_GROUP_ID = "independent-degree";
export interface StudyGroup { id: string; name: string }
export interface Category { id: string; name: string; groupId?: string }
export interface Subject { id: string; categoryId: string; name: string; color: string }
export type StudyMode = "main" | "side";
export type StudyActivity = "lecture" | "review" | "unspecified";
export interface SessionDetails {
  mode?: StudyMode;
  activity?: StudyActivity;
  planDayId?: string | null;
  lessonId?: string | null;
}
export interface Lesson { id: string; title: string }
export interface PlanPlacement {
  date: string;
  missed?: boolean;
  repeatedFrom?: string;
  rescheduled?: boolean;
}
export interface PlanDay { id: string; lessons: Lesson[]; fixedDate?: string; placements?: PlanPlacement[] }
export interface SubjectPlan { subjectId: string; startDay: string; days: PlanDay[] }
export interface Session extends SessionDetails {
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
  groups: StudyGroup[];
  categories: Category[];
  subjects: Subject[];
  sessions: Session[];
  goals: Goal[];
  rests: Rest[];
  plans: SubjectPlan[];
}

export type StudyAction =
  | ({ type: "category.save" } & Category)
  | { type: "category.delete"; id: string }
  | ({ type: "subject.save" } & Subject)
  | { type: "subject.delete"; id: string }
  | ({ type: "timer.start"; id: string; subjectId: string } & SessionDetails)
  | ({ type: "timer.switch"; id: string; subjectId: string; activeId: string } & SessionDetails)
  | { type: "timer.stop"; id: string; endedAt: string }
  | { type: "session.save"; session: Session }
  | { type: "session.delete"; id: string }
  | { type: "session.memo"; id: string; memo: string }
  | { type: "session.assign"; id: string; lessonId: string | null; planDayId?: string | null }
  | { type: "plan.save"; plan: SubjectPlan }
  | { type: "plan.day.repeat"; subjectId: string; planDayId: string; fromDate: string; toDate: string }
  | { type: "plan.day.missed"; subjectId: string; planDayId: string; date: string; missed: boolean }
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
  return {
    groups: [{ id: DEFAULT_GROUP_ID, name: "독학사" }],
    categories: [{ id: "stage-2", name: "2단계", groupId: DEFAULT_GROUP_ID }],
    subjects: [], sessions: [], goals: [{ day: GOAL_START, minutes: 120 }], rests: [], plans: [],
  };
}

/** Snapshots created by the original tracker acquire defaults on read in both storage modes. */
export function normalizeStudyState(state: Omit<StudyState, "groups" | "plans"> & Partial<Pick<StudyState, "groups" | "plans">>): StudyState {
  return {
    ...state,
    groups: state.groups ?? [{ id: DEFAULT_GROUP_ID, name: "독학사" }],
    categories: state.categories.map((category) => ({ ...category, groupId: category.groupId ?? DEFAULT_GROUP_ID })),
    plans: state.plans ?? [],
    sessions: state.sessions.map((session) => ({
      ...session, mode: session.mode ?? "main", activity: session.activity ?? "unspecified",
      planDayId: session.planDayId ?? null, lessonId: session.lessonId ?? null,
    })),
  };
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

function sessionDetails(state: StudyState, subjectId: string, value: Record<string, unknown>, previous?: Session): Required<SessionDetails> {
  const mode = value.mode === undefined ? previous?.mode ?? "main" : value.mode;
  const activity = value.activity === undefined ? previous?.activity ?? "unspecified" : value.activity;
  if (mode !== "main" && mode !== "side") throw new StudyError("공부 구분을 확인해 줘.");
  if (activity !== "lecture" && activity !== "review" && activity !== "unspecified") throw new StudyError("공부 유형을 확인해 줘.");
  if (mode === "side") {
    if (value.lessonId != null || value.planDayId != null) throw new StudyError("틈공부는 계획 일차나 차시에 연결할 수 없어.");
    return { mode, activity, planDayId: null, lessonId: null };
  }
  const sameSubject = previous?.subjectId === subjectId;
  const rawLesson = value.lessonId === undefined && sameSubject ? previous?.lessonId : value.lessonId;
  // Selecting another lesson implies its own plan day, including when editing an existing record.
  const rawDay = value.planDayId === undefined && value.lessonId === undefined && sameSubject ? previous?.planDayId : value.planDayId;
  const lessonId = rawLesson == null ? null : identifier(rawLesson);
  let planDayId = rawDay == null ? null : identifier(rawDay);
  if (lessonId || planDayId) {
    const days = state.plans.find((plan) => plan.subjectId === subjectId)?.days ?? [];
    const day = lessonId ? days.find((item) => item.lessons.some((lesson) => lesson.id === lessonId)) :
      days.find((item) => item.id === planDayId);
    if (!day || (planDayId && planDayId !== day.id)) throw new StudyError("선택한 과목의 학습 일차와 차시를 확인해 줘.");
    planDayId = day.id;
  }
  return { mode, activity, planDayId, lessonId };
}

function checkSchedules(state: StudyState, plans: SubjectPlan[]): StudyState {
  try {
    for (const plan of plans) schedulePlan(state, plan.subjectId);
  } catch (error) {
    if (error instanceof RangeError) throw new StudyError(error.message);
    throw error;
  }
  return state;
}

function withSessions(state: StudyState, sessions: Session[]): StudyState {
  const assigned = new Set(sessions.map((session) => session.planDayId).filter(Boolean));
  const plans = state.plans.map((plan) => {
    if (!plan.days.some((day) => assigned.has(day.id) !== Boolean(day.fixedDate))) return plan;
    const schedule = schedulePlan(state, plan.subjectId);
    return { ...plan, days: plan.days.map((day, index) => {
      if (assigned.has(day.id)) return day.fixedDate ? day : { ...day, fixedDate: schedule[index].date };
      if (!day.fixedDate) return day;
      const { fixedDate: _fixedDate, ...unfixed } = day;
      return unfixed;
    }) };
  });
  const next = { ...state, sessions, plans };
  return checkSchedules(next, plans.filter((plan, index) => plan !== state.plans[index]));
}

function savePlan(state: StudyState, raw: unknown): StudyState {
  const value = object(raw);
  const subjectId = identifier(value.subjectId);
  verifySubject(state, subjectId);
  const startDay = dayValue(value.startDay);
  if (!Array.isArray(value.days)) throw new StudyError("학습 일차 목록을 확인해 줘.");
  const otherPlans = state.plans.filter((plan) => plan.subjectId !== subjectId);
  const previous = state.plans.find((plan) => plan.subjectId === subjectId);
  const dayIds = new Set(otherPlans.flatMap((plan) => plan.days.map((day) => day.id)));
  const lessonIds = new Set(otherPlans.flatMap((plan) => plan.days.flatMap((day) => day.lessons.map((lesson) => lesson.id))));
  function unique(rawId: unknown, seen: Set<string>) {
    const id = identifier(rawId);
    if (seen.has(id)) throw new StudyError("학습 항목의 식별자가 반복돼.");
    seen.add(id);
    return id;
  }
  const days: PlanDay[] = value.days.map((row) => {
    const day = object(row);
    const id = unique(day.id, dayIds);
    if (!Array.isArray(day.lessons)) throw new StudyError("차시 목록을 확인해 줘.");
    const lessons = day.lessons.map((item) => {
      const lesson = object(item);
      return { id: unique(lesson.id, lessonIds), title: requiredText(lesson.title, "차시 이름") };
    });
    const saved = previous?.days.find((item) => item.id === id);
    return { ...saved, id, lessons };
  });
  const linkedDays = new Map(days.map((day) => [day.id, new Set(day.lessons.map((lesson) => lesson.id))]));
  if (previous?.days.some((day) => day.placements?.length && !linkedDays.has(day.id))) {
    throw new StudyError("이월 또는 미달성 이력이 있는 일차는 삭제할 수 없어.", 409);
  }
  for (const session of state.sessions) {
    if (session.subjectId !== subjectId || !session.planDayId) continue;
    const lessons = linkedDays.get(session.planDayId);
    if (!lessons || (session.lessonId && !lessons.has(session.lessonId))) {
      throw new StudyError("공부 기록이 연결된 일차나 차시를 변경하려면 먼저 해당 기록의 연결을 옮겨 줘.", 409);
    }
  }
  if (days.length === 0) return { ...state, plans: otherPlans };
  const plan = { subjectId, startDay, days };
  return checkSchedules({ ...state, plans: [...otherPlans, plan] }, [plan]);
}

function setPlacement(day: PlanDay, placement: PlanPlacement): PlanDay {
  const placements = [...(day.placements ?? []).filter((item) => item.date !== placement.date), placement];
  return { ...day, placements: placements.sort((left, right) => left.date.localeCompare(right.date)) };
}

function removePlacement(day: PlanDay, date: string): PlanDay {
  const { placements = [], ...original } = day;
  const remaining = placements.filter((placement) => placement.date !== date);
  return remaining.length ? { ...original, placements: remaining } : original;
}

function savePlanDays(state: StudyState, plan: SubjectPlan, days: PlanDay[]) {
  const next = { ...plan, days };
  return checkSchedules({ ...state, plans: state.plans.map((item) => item === plan ? next : item) }, [next]);
}

function findPlanDay(state: StudyState, action: Record<string, unknown>) {
  const subjectId = identifier(action.subjectId);
  const planDayId = identifier(action.planDayId);
  const plan = state.plans.find((item) => item.subjectId === subjectId);
  const dayIndex = plan?.days.findIndex((item) => item.id === planDayId) ?? -1;
  if (!plan || dayIndex < 0) throw new StudyError("해당 과목의 계획 일차를 찾을 수 없어.", 404);
  return { plan, dayIndex, day: plan.days[dayIndex] };
}

function changeMissedPlacement(state: StudyState, action: Record<string, unknown>, today: string): StudyState {
  const { plan, day } = findPlanDay(state, action);
  const date = dayValue(action.date);
  const missed = action.missed;
  if (typeof missed !== "boolean") throw new StudyError("미달성 표시를 확인해 줘.");
  if (date >= today) throw new StudyError("지난 학습일의 계획을 선택해 줘.");
  const occurrence = schedulePlanPlacements(state, plan.subjectId).find((item) => item.id === day.id && item.date === date);
  if (!occurrence) throw new StudyError("선택한 날의 계획이 바뀌었어. 달력에서 다시 선택해 줘.", 409);
  if (Boolean(occurrence.missed) === missed) return state;
  const saved = day.placements?.find((item) => item.date === date);
  const hasOtherHistory = saved?.rescheduled || saved?.repeatedFrom ||
    day.placements?.some((item) => item.repeatedFrom === date);
  const changed = missed || hasOtherHistory
    ? setPlacement(day, { ...saved, date, missed })
    : removePlacement(day, date);
  return savePlanDays(state, plan, plan.days.map((item) => item === day ? changed : item));
}

function repeatPlanDay(state: StudyState, action: Record<string, unknown>, today: string): StudyState {
  const { plan, dayIndex, day } = findPlanDay(state, action);
  const fromDate = dayValue(action.fromDate);
  const toDate = dayValue(action.toDate);
  const existing = day.placements?.find((placement) => placement.date === toDate);
  if (existing?.repeatedFrom === fromDate) return state;
  if (fromDate >= toDate) throw new StudyError("지난 학습일의 계획을 선택해 줘.");
  if (toDate !== today) throw new StudyError("학습일이 바뀌었어. 오늘 일정을 다시 확인해 줘.", 409);
  const source = schedulePlanPlacements(state, plan.subjectId).find((item) => item.id === day.id && item.date === fromDate);
  if (!source) throw new StudyError("선택한 날의 계획이 바뀌었어. 달력에서 다시 선택해 줘.", 409);
  const canonical = schedulePlan(state, plan.subjectId);
  const occupied = plan.days.some((item, index) => item.id !== day.id &&
    ((index < dayIndex && canonical[index].date === toDate) || item.fixedDate === toDate ||
      item.placements?.some((placement) => placement.date === toDate)));
  if (existing || occupied) throw new StudyError("오늘은 이미 일정이 고정된 일차가 있어. 오늘 계획을 확인해 줘.", 409);

  const savedSource = day.placements?.find((item) => item.date === fromDate);
  const repeated = setPlacement(setPlacement(day, { ...savedSource, date: fromDate, missed: true }),
    { date: toDate, repeatedFrom: fromDate });
  const assigned = new Set(state.sessions.filter((session) => session.subjectId === plan.subjectId).map((session) => session.planDayId));
  const days = plan.days.map((item, index) => {
    if (index === dayIndex) return repeated;
    if (index < dayIndex || item.fixedDate || assigned.has(item.id) || canonical[index].date >= toDate) return item;
    // Past pending days keep their calendar dates and can still be scheduled after today's repeat.
    const date = canonical[index].date;
    const placements = (item.placements ?? []).map((placement) => placement.date < toDate
      ? { ...placement, rescheduled: true } : placement);
    return placements.some((placement) => placement.date === date) ? { ...item, placements }
      : setPlacement({ ...item, placements }, { date, rescheduled: true });
  });
  return savePlanDays(state, plan, days);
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
      const id = identifier(action.id);
      const existing = state.categories.find((category) => category.id === id);
      const groupId = action.groupId === undefined ? existing?.groupId ?? DEFAULT_GROUP_ID : identifier(action.groupId);
      if (!state.groups.some((group) => group.id === groupId)) throw new StudyError("대분류를 찾을 수 없어.", 404);
      const row = { id, name: requiredText(action.name, "카테고리 이름"), groupId };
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
      if (state.plans.some((plan) => plan.subjectId === id && plan.days.length)) {
        throw new StudyError("학습 목표가 남아 있어. 목표를 비운 뒤 과목을 삭제해 줘.", 409);
      }
      return { ...state, subjects: state.subjects.filter((item) => item.id !== id), plans: state.plans.filter((plan) => plan.subjectId !== id) };
    }
    case "timer.start":
    case "timer.switch": {
      const id = identifier(action.id);
      const subjectId = identifier(action.subjectId);
      verifySubject(state, subjectId);
      const current = activeSession(state);
      const details = sessionDetails(state, subjectId, action);
      const sameSelection = current?.subjectId === subjectId && current.mode === details.mode &&
        current.activity === details.activity && current.planDayId === details.planDayId && current.lessonId === details.lessonId;
      if (current?.id === id && sameSelection) return state;
      if (state.sessions.some((item) => item.id === id)) throw new StudyError("이미 사용한 기록 식별자야.", 409);

      let sessions = state.sessions;
      if (action.type === "timer.switch") {
        if (!current || current.id !== identifier(action.activeId)) {
          throw new StudyError("진행 중인 공부가 변경됐어. 다시 확인해 줘.", 409);
        }
        if (sameSelection) throw new StudyError("이미 같은 공부를 진행하고 있어.", 409);
        if (current.startedAt! >= instant) throw new StudyError("공부 시작 직후야. 잠시 후 전환해 줘.", 409);
        sessions = upsert(sessions, { ...current, endedAt: instant });
      } else if (current) {
        throw new StudyError("이미 진행 중인 공부가 있어. 과목 전환을 이용해 줘.", 409);
      }
      const session: Session = { id, subjectId, startedAt: instant, endedAt: null, day: null, minutes: null, memo: "", ...details };
      ensureNoOverlap(sessions, session);
      return withSessions(state, [...sessions, session]);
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
      const previous = state.sessions.some((item) => item.id === id) ? completedSession(state, id) : undefined;
      const details = sessionDetails(state, subjectId, value, previous);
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
      return withSessions(state, upsert(state.sessions, { ...session, ...details }));
    }
    case "session.delete": {
      const id = identifier(action.id);
      if (!state.sessions.some((item) => item.id === id)) return state;
      completedSession(state, id);
      return withSessions(state, state.sessions.filter((item) => item.id !== id));
    }
    case "session.memo": {
      const session = completedSession(state, identifier(action.id));
      return { ...state, sessions: upsert(state.sessions, { ...session, memo: memoText(action.memo) }) };
    }
    case "session.assign": {
      const session = completedSession(state, identifier(action.id));
      if (action.lessonId === undefined) throw new StudyError("연결할 차시를 확인해 줘.");
      const details = sessionDetails(state, session.subjectId, { lessonId: action.lessonId, planDayId: action.planDayId }, session);
      return withSessions(state, upsert(state.sessions, { ...session, ...details }));
    }
    case "plan.save": return savePlan(state, action.plan);
    case "plan.day.missed": return changeMissedPlacement(state, action, today);
    case "plan.day.repeat": return repeatPlanDay(state, action, today);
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
      return checkSchedules({ ...state, rests: upsert(state.rests, { id, startDay, endDay, reason }) }, state.plans);
    }
    case "rest.delete": {
      const id = identifier(action.id);
      return { ...state, rests: state.rests.filter((item) => item.id !== id) };
    }
    default: throw new StudyError("지원하지 않는 작업이야.");
  }
}
