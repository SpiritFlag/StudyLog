import { DAY_MS, dayStartMs, isDay, periodBounds, studyDay, type Period } from "./dates";
import { StudyError, type StudyState } from "./study";

export interface StudyPeriodInput {
  period?: Period | "range";
  date?: string;
  month?: string;
  startDay?: string;
  endDay?: string;
}

export function resolvePeriod(input: StudyPeriodInput, now: Date) {
  const { date, month, startDay, endDay } = input;
  const period = input.period ?? (startDay !== undefined || endDay !== undefined ? "range" : month !== undefined ? "month" : "day");
  if (period === "range") {
    if (date !== undefined || month !== undefined || !isDay(startDay) || !isDay(endDay)) {
      throw new StudyError("기간 조회에는 시작일과 종료일을 YYYY-MM-DD로 지정해 줘.");
    }
    const duration = dayStartMs(endDay) - dayStartMs(startDay);
    if (duration < 0 || duration >= 366 * DAY_MS) {
      throw new StudyError("종료일은 시작일 이후 또는 같은 날이어야 하고 최대 366일까지 조회할 수 있어.");
    }
    return { startDay, endDay };
  }
  if (startDay !== undefined || endDay !== undefined || (month !== undefined && (period !== "month" || date !== undefined))) {
    throw new StudyError("월은 month 또는 date 중 하나로 지정하고, 시작일·종료일은 기간 조회에 사용해 줘.");
  }
  const anchor = month !== undefined ? month + "-01" : date ?? studyDay(now);
  if (!isDay(anchor)) throw new StudyError("날짜는 YYYY-MM-DD, 월은 YYYY-MM 형식으로 지정해 줘.");
  const bounds = periodBounds(anchor, period);
  if (!isDay(bounds.startDay) || !isDay(bounds.endDay)) throw new StudyError("지원하는 달력 범위를 벗어났어.");
  return bounds;
}

export function selectSubjects(state: StudyState, subject?: string) {
  if (subject === undefined) return state.subjects;
  const value = subject.trim();
  const byId = state.subjects.find(item => item.id === value);
  if (byId) return [byId];
  const byName = state.subjects.filter(item => item.name === value);
  if (byName.length === 0) throw new StudyError("등록된 과목 이름이나 과목 ID를 확인해 줘.");
  if (byName.length > 1) {
    const options = byName.map(item => {
      const category = state.categories.find(category => category.id === item.categoryId);
      return `${category?.name ?? ""} ${item.name} (${item.id})`.trim();
    });
    throw new StudyError(`이름이 같은 과목이 있어. 과목 ID로 선택해 줘. ${options.join(", ")}`);
  }
  return byName;
}

export function pageItems<T>(items: T[], offset = 0, limit = 20) {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new StudyError("offset은 0 이상, limit은 1~100 사이의 정수로 지정해 줘.");
  }
  const end = offset + limit;
  return { items: items.slice(offset, end), total: items.length, nextOffset: end < items.length ? end : null };
}
