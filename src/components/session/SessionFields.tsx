import type { Session, StudyActivity, StudyMode, StudyState } from "@/lib/study";
import { schedulePlan, schedulePlanPlacements, type ScheduledDay } from "@/lib/plans";
import { activityLabels } from "@/lib/analytics";
import { dayStart } from "./ui";
import styles from "./session.module.css";

export type StudySelection = {
  subjectId: string;
  activity: StudyActivity;
  mode: StudyMode;
  planDayId: string | null;
  lessonId: string | null;
};

export function recentSubject(state: StudyState, subjects = state.subjects): string {
  let latest = -Infinity;
  let subjectId = subjects[0]?.id || "";
  const eligible = new Set(subjects.map((subject) => subject.id));
  for (const session of state.sessions) {
    if (!eligible.has(session.subjectId)) continue;
    const time = session.startedAt ? Date.parse(session.startedAt) : session.day ? dayStart(session.day) : -Infinity;
    if (time >= latest) {
      latest = time;
      subjectId = session.subjectId;
    }
  }
  return subjectId;
}

export function todaySubject(state: StudyState, today: string): string {
  const scheduled = state.subjects.filter((subject) =>
    schedulePlanPlacements(state, subject.id).some((day) => day.date === today));
  return recentSubject(state, scheduled.length ? scheduled : state.subjects);
}

export function sessionSelection(session: Session): StudySelection {
  return {
    subjectId: session.subjectId,
    activity: session.activity ?? "unspecified",
    mode: session.mode ?? "main",
    planDayId: session.planDayId ?? null,
    lessonId: session.lessonId ?? null,
  };
}

export function newSelection(state: StudyState, subjectId: string, day?: string): StudySelection {
  const scheduled = day && schedulePlanPlacements(state, subjectId).find((item) => item.date === day);
  return { subjectId, activity: "lecture", mode: "main", planDayId: scheduled ? scheduled.id : null, lessonId: null };
}

export function SubjectOptions({ state }: { state: StudyState }) {
  return state.categories.map((category) => (
    <optgroup label={category.name} key={category.id}>
      {state.subjects.filter((subject) => subject.categoryId === category.id).map((subject) => (
        <option key={subject.id} value={subject.id}>{subject.name}</option>
      ))}
    </optgroup>
  ));
}

type FieldProps = {
  state: StudyState;
  selection: StudySelection;
  onChange: (selection: StudySelection) => void;
};

export function PlanFields({ state, selection, onChange, placement }: FieldProps & { placement?: ScheduledDay }) {
  const days = schedulePlan(state, selection.subjectId);
  if (!days.length) return null;
  const selectedDay = days.find((day) => day.id === selection.planDayId);
  return <>
    <label className={styles.field}>
      계획 일차
      <select value={selectedDay?.id ?? ""} onChange={(e) => onChange({ ...selection, planDayId: e.target.value || null, lessonId: null })}>
        <option value="">일차 지정 안 함</option>
        {days.map((day) => <option key={day.id} value={day.id}>{day.number}일차 · {placement?.id === day.id ? placement.date : day.date}</option>)}
      </select>
    </label>
    <label className={styles.field}>
      학습 차시
      <select disabled={!selectedDay?.lessons.length} value={selection.lessonId ?? ""} onChange={(e) => onChange({ ...selection, lessonId: e.target.value || null })}>
        <option value="">차시 없이 공부</option>
        {selectedDay?.lessons.map((lesson) => <option value={lesson.id} key={lesson.id}>{lesson.title}</option>)}
      </select>
    </label>
  </>;
}

export function StudyFields({ state, selection, onChange }: FieldProps) {
  return (
    <div className={styles.studyFields}>
      <label className={styles.field}>
        학습 유형
        <select value={selection.activity} onChange={(e) => onChange({ ...selection, activity: e.target.value as StudyActivity })}>
          {Object.entries(activityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <label className={styles.field}>
        기록 구분
        <select value={selection.mode} onChange={(e) => {
          const mode = e.target.value as StudyMode;
          onChange(mode === "side" ? { ...selection, mode, planDayId: null, lessonId: null } : { ...selection, mode });
        }}>
          <option value="main">본공부</option>
          <option value="side">틈공부</option>
        </select>
      </label>
      {selection.mode === "main" && <PlanFields state={state} selection={selection} onChange={onChange} />}
    </div>
  );
}
