"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Check, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { activityLabels, studyKind, studyKindLabels, subjectHistory } from "@/lib/analytics";
import { DAY_MS, dayStartMs } from "@/lib/dates";
import { sessionSeconds } from "@/lib/plans";
import type { Session, StudyActivity, StudyMode, StudyState } from "@/lib/study";
import { recentSubject } from "./SessionFields";
import { clockLabel, dayLabel, Dot, duration, seoulInput } from "./ui";
import styles from "./journal.module.css";

export type RecordAction = { kind: "edit" | "memo" | "remove"; original: Session };
type OpenRecord = (action: RecordAction) => void;
type RecordProps = { state: StudyState; day: string; sessions: Session[]; onOpen: OpenRecord };
type LessonLabel = { day: number; lesson?: number; title: string };
type Entry = {
  session: Session;
  subject?: StudyState["subjects"][number];
  plan?: LessonLabel;
  total: number;
  seconds: number;
};

function indexPlans(plans: StudyState["plans"]) {
  const days = new Map<string, LessonLabel>();
  const lessons = new Map<string, LessonLabel>();
  for (const plan of plans) {
    plan.days.forEach((day, dayIndex) => {
      const number = dayIndex + 1;
      days.set(day.id, { day: number, title: `계획 ${number}일차 · 차시 미지정` });
      day.lessons.forEach((lesson, lessonIndex) => {
        const ordinal = lessonIndex + 1;
        lessons.set(lesson.id, { day: number, lesson: ordinal, title: `계획 ${number}일차 · ${ordinal}차시 · ${lesson.title}` });
      });
    });
  }
  return { days, lessons };
}

function timeRange(session: Session) {
  if (!session.startedAt || !session.endedAt) return "총시간으로 입력";
  const first = seoulInput(session.startedAt), last = seoulInput(session.endedAt);
  if (first.slice(0, 10) === last.slice(0, 10)) {
    return `${clockLabel(session.startedAt)} – ${clockLabel(session.endedAt)}`;
  }
  return `${first.slice(5, 10)} ${clockLabel(session.startedAt)} – ${last.slice(5, 10)} ${clockLabel(session.endedAt)}`;
}

type RowStyle = "lesson" | "side" | "today";

function RecordRows({ entries, variant, onOpen }: { entries: Entry[]; variant: RowStyle; onOpen: OpenRecord }) {
  return <ul className={styles.rows} data-variant={variant}>
    {entries.map(({ session, subject, plan, seconds, total }) => {
      const side = session.mode === "side";
      const activity = activityLabels[session.activity ?? "unspecified"];
      const kind = variant === "today" || !session.activity || session.activity === "unspecified"
        ? studyKindLabels[studyKind(session)] : activity;
      const time = timeRange(session);
      const memoLabel = session.memo ? "메모 편집" : "메모 쓰기";
      return <li key={session.id} className={styles.row}>
        <span className={styles.time} title={time}>{time}</span>
        {variant !== "lesson" && <span className={styles.subjectName}>
          <Dot color={subject?.color ?? "var(--muted)"} />{subject?.name}
        </span>}
        {variant === "today" && <span className={styles.rowPlan} title={plan?.title}>
          {plan?.title ?? (side ? "—" : "계획 외 공부")}
        </span>}
        <span className={styles.kind} title={side && kind !== activity && session.activity !== "unspecified" ? activity : undefined}>{kind}</span>
        <span className={styles.timeSpent}><strong>{duration(total)}</strong>
          {seconds < total && <small>이 학습일 {duration(seconds)}</small>}
        </span>
        <span className={styles.memo} title={session.memo}>{session.memo}</span>
        <div className={styles.actions}>
          <button type="button" title={memoLabel} aria-label={memoLabel} onClick={() => onOpen({ kind: "memo", original: session })}><NotebookPen size={14} /></button>
          <button type="button" title="수정" aria-label="수정" onClick={() => onOpen({ kind: "edit", original: session })}><Pencil size={14} /></button>
          <button type="button" title="삭제" aria-label="삭제" onClick={() => onOpen({ kind: "remove", original: session })}><Trash2 size={14} /></button>
        </div>
      </li>;
    })}
  </ul>;
}

function MainLessonGroups({ entries, onOpen }: { entries: Entry[]; onOpen: OpenRecord }) {
  const byLesson = new Map<LessonLabel | undefined, Entry[]>();
  for (const entry of entries) {
    const group = byLesson.get(entry.plan);
    if (group) group.push(entry);
    else byLesson.set(entry.plan, [entry]);
  }
  const order = [...byLesson].sort(([a], [b]) =>
    (a?.day ?? Infinity) - (b?.day ?? Infinity) || (a?.lesson ?? Infinity) - (b?.lesson ?? Infinity));
  return <div className={styles.lessonGroups}>{order.map(([lesson, records]) => {
    const totals: Record<StudyActivity, number> = { lecture: 0, review: 0, unspecified: 0 };
    for (const row of records) totals[row.session.activity ?? "unspecified"] += row.seconds;
    return <section key={lesson?.title ?? "outside"} className={styles.lesson}>
      <div className={styles.lessonHeader}>
        <h4>{lesson?.title ?? "계획 외 공부"}</h4>
        <span>{(Object.keys(totals) as StudyActivity[]).filter(type => totals[type] > 0)
          .map(type => activityLabels[type] + " " + duration(totals[type])).join(" · ")}</span>
      </div>
      <RecordRows entries={records} variant="lesson" onOpen={onOpen} />
    </section>;
  })}</div>;
}

export function JournalRecords({ state, day, sessions, onOpen, view }: RecordProps & { view: "date" | "today" | StudyMode }) {
  const links = useMemo(() => view === "side" ? undefined : indexPlans(state.plans), [state.plans, view]);
  const subjects = useMemo(() => new Map(state.subjects.map(s => [s.id, s])), [state.subjects]);
  const start = dayStartMs(day);
  const entries: Entry[] = sessions.map(session => {
    const total = sessionSeconds(session);
    const seconds = session.startedAt && session.endedAt
      ? (Math.min(start + DAY_MS, Date.parse(session.endedAt)) - Math.max(start, Date.parse(session.startedAt))) / 1000
      : total;
    return {
      session, subject: subjects.get(session.subjectId), total, seconds,
      plan: links?.lessons.get(session.lessonId ?? "") ?? links?.days.get(session.planDayId ?? ""),
    };
  });
  if (view === "today") return <RecordRows entries={entries} variant="today" onOpen={onOpen} />;
  if (view === "main") return <MainLessonGroups entries={entries} onOpen={onOpen} />;
  if (view === "side") return <RecordRows entries={entries} variant="lesson" onOpen={onOpen} />;

  const main = new Map<string, Entry[]>();
  const side: Entry[] = [];
  for (const row of entries) {
    if (row.session.mode === "side") side.push(row);
    else {
      const group = main.get(row.session.subjectId);
      if (group) group.push(row);
      else main.set(row.session.subjectId, [row]);
    }
  }
  return <div className={styles.dateGroups}>
    {main.size > 0 && <section aria-label="본공부">
      <h3 className={styles.sectionTitle}>본공부</h3>
      {[...main].map(([id, group]) => <div key={id} className={styles.subjectGroup}>
        <div className={styles.groupName}><Dot color={group[0].subject?.color ?? "var(--muted)"} />{group[0].subject?.name}</div>
        <MainLessonGroups entries={group} onOpen={onOpen} />
      </div>)}
    </section>}
    {side.length > 0 && <section aria-label="틈공부">
      <h3 className={styles.sectionTitle}>틈공부</h3>
      <RecordRows entries={side} variant="side" onOpen={onOpen} />
    </section>}
  </div>;
}

function SubjectDays({ state, subjectId, onOpen }: { state: StudyState; subjectId: string; onOpen: OpenRecord }) {
  const subject = state.subjects.find(s => s.id === subjectId);
  const [mode, setMode] = useState<StudyMode>("main");
  const [selectedDay, setSelectedDay] = useState("");
  const rows = useMemo(() => subjectHistory(state.sessions, subjectId, mode), [state.sessions, subjectId, mode]);
  const current = rows.find(row => row.day === selectedDay) ?? rows.at(-1);
  const dayNav = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const nav = dayNav.current;
    const selected = nav?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
    if (!nav || !selected) return;
    const box = nav.getBoundingClientRect();
    const button = selected.getBoundingClientRect();
    if (button.left < box.left) nav.scrollLeft += button.left - box.left;
    if (button.right > box.right) nav.scrollLeft += button.right - box.right;
  }, [current?.day, mode]);
  return <div className={styles.journal} style={{ "--subject-color": subject?.color } as CSSProperties}>
    <div className={styles.journalHead}>
      <h3>{subject?.name}</h3>
      <div className="segment" role="group" aria-label="학습일차 포함 여부">
        <button type="button" aria-pressed={mode === "main"} onClick={() => setMode("main")}>본공부</button>
        <button type="button" aria-pressed={mode === "side"} onClick={() => setMode("side")}>틈공부</button>
      </div>
    </div>
    {mode === "main" && current && <>
      <div className={styles.dayTabs} ref={dayNav} role="group" aria-label="학습 일차">
        {rows.map(row => <button key={row.day} type="button" aria-pressed={row.day === current.day}
          title={dayLabel(row.day)} onClick={() => setSelectedDay(row.day)}>{row.number}일차</button>)}
      </div>
      <div className={styles.dayCaption}><h4>{current.day.slice(0, 4)}년 {dayLabel(current.day)}</h4><span>총 {duration(current.seconds)}</span></div>
      <JournalRecords view="main" sessions={current.sessions} state={state} day={current.day} onOpen={onOpen} />
    </>}
    {mode === "side" && rows.map(row => <section key={row.day} className={styles.sideDay}>
      <div className={styles.dayCaption}><h4>{row.day.slice(0, 4)}년 {dayLabel(row.day)}</h4><span>총 {duration(row.seconds)}</span></div>
      <JournalRecords view="side" sessions={row.sessions} state={state} day={row.day} onOpen={onOpen} />
    </section>)}
    {rows.length === 0 && <p className="empty-note">이 과목의 {mode === "main" ? "본공부" : "틈공부"} 기록이 없어요.</p>}
  </div>;
}

const SUBJECT_KEY = "studylog:journal:subject";

export function SubjectJournal({ state, onOpen }: { state: StudyState; onOpen: OpenRecord }) {
  const [selection, setSelection] = useState(() => {
    try {
      const saved = window.localStorage.getItem(SUBJECT_KEY);
      if (saved && state.subjects.some(s => s.id === saved)) return saved;
    } catch { /* Browsing with storage disabled. */ }
    return recentSubject(state);
  });
  const subjectId = state.subjects.find(s => s.id === selection)?.id ?? recentSubject(state);
  useEffect(() => {
    if (!subjectId) return;
    try { window.localStorage.setItem(SUBJECT_KEY, subjectId); } catch { /* Browsing with storage disabled. */ }
  }, [subjectId]);
  return <>
    <h2 className={styles.heading}>과목별 공부내역</h2>
    {state.subjects.length === 0 && <p className="empty-note">등록된 과목이 없어요.</p>}
    {state.categories.map(category => {
      const subjects = state.subjects.filter(s => s.categoryId === category.id);
      if (!subjects.length) return null;
      const group = state.groups.find(g => g.id === category.groupId);
      return <div key={category.id} className={styles.stage} role="group" aria-label={category.name}>
        <h3>{group && group.name + " "}{category.name}</h3>
        <div className={styles.subjects}>{subjects.map(s => <button key={s.id} type="button" aria-pressed={s.id === subjectId}
          style={{ "--subject-color": s.color } as CSSProperties} onClick={() => setSelection(s.id)}>
          <span>{s.name}</span>{s.id === subjectId && <Check size={14} aria-hidden="true" />}
        </button>)}</div>
      </div>;
    })}
    {subjectId && <SubjectDays key={subjectId} subjectId={subjectId} state={state} onOpen={onOpen} />}
  </>;
}
