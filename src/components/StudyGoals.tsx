"use client";

import { useState, type DragEvent } from "react";
import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, Pencil, Plus, X } from "lucide-react";
import { DAY_MS, periodBounds, studyDay } from "@/lib/dates";
import { schedulePlan, sessionSeconds, type ScheduledDay } from "@/lib/plans";
import type { Lesson, PlanDay, Session, SubjectPlan } from "@/lib/study";
import { clockLabel, duration, type SessionViewProps } from "./session/ui";
import styles from "./goals.module.css";

function newLesson(): Lesson {
  return { id: crypto.randomUUID(), title: "" };
}

function newDay(): PlanDay {
  return { id: crypto.randomUUID(), lessons: [] };
}

function resizeDays(days: PlanDay[], count: number) {
  if (count <= days.length) return days.slice(0, count);
  return [...days, ...Array.from({ length: count - days.length }, newDay)];
}

function PlanEditor({ plan, subjectId, today, sessions, editDayId, onSave, onCancel }: {
  plan?: SubjectPlan;
  subjectId: string;
  today: string;
  sessions: Session[];
  editDayId?: string;
  onSave: (plan: SubjectPlan) => Promise<boolean>;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<SubjectPlan>(() => plan ? structuredClone(plan) : {
    subjectId, startDay: today, days: [],
  });
  const [lengthInput, setLengthInput] = useState(String(plan?.days.length ?? 14));
  const [busy, setBusy] = useState(false);
  const [source] = useState(() => JSON.stringify(plan));
  const stale = source !== JSON.stringify(plan);
  const usedLessons = new Set(sessions.map(s => s.lessonId));
  const usedDays = new Set(sessions.map(s => s.planDayId));
  const savedLessons = new Set(plan?.days.flatMap(day => day.lessons.map(lesson => lesson.id)));
  const minDays = draft.days.reduce((min, day, i) =>
    usedDays.has(day.id) || day.lessons.some(l => l.title.trim() || savedLessons.has(l.id)) ? i + 1 : min, 1);
  const dayCount = Number(lengthInput);
  // Keep bulk creation bounded before allocating UUIDs; longer existing plans remain editable.
  const maxDays = Math.max(9999, plan?.days.length ?? 0);
  const validCount = Number.isSafeInteger(dayCount) && dayCount >= minDays && dayCount <= maxDays;
  function replaceDay(id: string, update: (day: PlanDay) => PlanDay) {
    setDraft(prev => ({ ...prev, days: prev.days.map(day => day.id === id ? update(day) : day) }));
  }
  function setDays(days: PlanDay[]) {
    setDraft({ ...draft, days });
    setLengthInput(String(days.length));
  }
  return (
    <form className={styles.editor} onSubmit={async e => {
      e.preventDefault();
      if (busy || stale || !validCount) return;
      const days = resizeDays(draft.days, dayCount).map(day => ({
        ...day, lessons: day.lessons.filter(lesson => savedLessons.has(lesson.id) || lesson.title.trim()),
      }));
      setBusy(true);
      try { if (await onSave({ ...draft, days })) onCancel(); } finally { setBusy(false); }
    }}>
      {!editDayId && <div className={styles.planFields}>
        <label>계획 시작일
          <input required type="date" value={draft.startDay}
            onChange={e => setDraft({ ...draft, startDay: e.target.value })} />
        </label>
        <label>계획 기간 (일)
          <input required type="number" min={minDays} max={maxDays} step="1"
            value={lengthInput} onChange={e => setLengthInput(e.target.value)} />
        </label>
      </div>}
      {!plan && <p className={styles.hint}>차시는 계획을 만든 뒤 일차별로 추가할 수 있어.</p>}
      {plan && validCount && dayCount > draft.days.length &&
        <p className={styles.hint}>저장하면 뒤에 빈 일차 {dayCount - draft.days.length}개가 추가돼.</p>}
      {lengthInput !== "" && dayCount < minDays && minDays > 1 &&
        <p role="alert">차시나 공부 기록이 있는 {minDays}일차까지는 남겨 줘.</p>}
      {draft.days.map((day, index) => (!editDayId || day.id === editDayId) && (!validCount || index < dayCount) && (
        <fieldset key={day.id} className={styles.editDay}>
          <legend>계획 {index + 1}일차</legend>
          {day.lessons.map((lesson, i) => (
            <div key={lesson.id} className={styles.inputRow}>
              <label>{i + 1}차시
                <input required={savedLessons.has(lesson.id)} aria-label={`계획 ${index + 1}일차 ${i + 1}차시 이름`} placeholder="예: 1장 회계의 기초"
                  value={lesson.title} onChange={e => replaceDay(day.id, d => ({
                    ...d, lessons: d.lessons.map(l => l.id === lesson.id ? { ...l, title: e.target.value } : l),
                  }))} />
              </label>
              <button type="button" className="icon-btn" aria-label={`${index + 1}일차 ${i + 1}차시 삭제`}
                disabled={usedLessons.has(lesson.id)}
                onClick={() => replaceDay(day.id, d => ({ ...d, lessons: d.lessons.filter(l => l.id !== lesson.id) }))}><X size={16} /></button>
            </div>
          ))}
          <div className="button-row">
            <button type="button" className="text-btn" onClick={() => replaceDay(day.id, d => ({ ...d, lessons: [...d.lessons, newLesson()] }))}><Plus size={15} />차시 추가</button>
            {!editDayId && <button type="button" className="text-btn" disabled={!validCount || dayCount <= 1 || usedDays.has(day.id) || day.lessons.some(l => usedLessons.has(l.id))}
              onClick={() => {
                setDraft({ ...draft, days: draft.days.filter(d => d.id !== day.id) });
                setLengthInput(String(dayCount - 1));
              }}>일차 삭제</button>}
          </div>
        </fieldset>
      ))}
      {plan && !editDayId && <button type="button" className="subtle-btn" disabled={!validCount || dayCount >= maxDays} onClick={() => setDays(resizeDays(draft.days, dayCount + 1))}><Plus size={16} />계획 일차 추가</button>}
      {stale && <p role="alert">다른 화면에서 계획이 바뀌었어. 취소한 뒤 최신 계획을 다시 열어 줘.</p>}
      <div className="button-row">
        <button className="primary" disabled={busy || stale}>계획 저장</button>
        <button type="button" className="subtle-btn" disabled={busy} onClick={onCancel}>취소</button>
        {plan && !editDayId && !sessions.some(s => s.planDayId || s.lessonId) &&
          <button type="button" className="text-btn" disabled={busy || stale} onClick={async () => {
            if (!window.confirm("이 과목의 공부 계획을 삭제할까?")) return;
            setBusy(true);
            try { if (await onSave({ ...plan, days: [] })) onCancel(); } finally { setBusy(false); }
          }}>계획 삭제</button>}
      </div>
    </form>
  );
}

function PlanCalendar({ days, month, selected, today, rests, onMonth, onSelect }: {
  days: ScheduledDay[];
  month: string;
  selected: string;
  today: string;
  rests: SessionViewProps["state"]["rests"];
  onMonth: (month: string) => void;
  onSelect: (day: ScheduledDay) => void;
}) {
  const { startDay, endDay } = periodBounds(month, "month");
  const startMs = Date.parse(startDay + "T00:00:00Z");
  const offset = (new Date(startMs).getUTCDay() + 6) % 7;
  const count = Math.ceil((offset + Number(endDay.slice(8))) / 7) * 7;
  const cells = [];
  const byDate = new Map(days.map(day => [day.date, day]));
  for (let index = 0; index < count; index++) {
    const iso = new Date(startMs + (index - offset) * DAY_MS).toISOString();
    if (iso[0] === "+" || iso[0] === "-") {
      cells.push(<span key={index} />);
      continue;
    }
    const date = iso.slice(0, 10);
    const day = byDate.get(date);
    const isRest = rests.some(r => r.startDay <= date && date <= r.endDay);
    const inMonth = date.slice(0, 7) === month.slice(0, 7);
    cells.push(<button key={date} type="button" disabled={!day} className={styles.cell}
      data-outside={!inMonth} data-today={date === today} aria-pressed={!!day && day.id === selected}
      aria-label={date + (day ? ` 계획 ${day.number}일차` : "") + (isRest ? " 휴식" : "")}
      onClick={() => day && onSelect(day)}>
      <span>{Number(date.slice(8))}</span>
      {day && <strong>{day.number}일차</strong>}{isRest && <small>휴식</small>}
    </button>);
  }
  return <div className={styles.calendar}>
    <div className={styles.monthNav}>
      <button type="button" className="icon-btn" aria-label="이전 달" disabled={startDay === "0000-01-01"} onClick={() => onMonth(periodBounds(month, "month", -1).startDay)}><ChevronLeft size={18} /></button>
      <strong>{Number(month.slice(0, 4))}년 {Number(month.slice(5, 7))}월</strong>
      <button type="button" className="icon-btn" aria-label="다음 달" disabled={startDay === "9999-12-01"} onClick={() => onMonth(periodBounds(month, "month", 1).startDay)}><ChevronRight size={18} /></button>
    </div>
    <div className={styles.grid}>
      {["월","화","수","목","금","토","일"].map(d => <span className={styles.weekday} key={d}>{d}</span>)}
      {cells}
    </div>
  </div>;
}

const RECORD_TYPE = "application/x-studylog-record";
function SubjectGoals({ state, act, now, subjectId }: SessionViewProps & { subjectId: string }) {
  const today = studyDay(now);
  const plan = state.plans.find(p => p.subjectId === subjectId);
  const days = schedulePlan(state, subjectId);
  const initialDay = days.find(d => d.date >= today) ?? days.at(-1);
  const [editor, setEditor] = useState<{ dayId?: string } | null>(null);
  const [selectedId, setSelectedId] = useState(initialDay?.id);
  const [month, setMonth] = useState(initialDay?.date ?? today);
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const selected = days.find(d => d.id === selectedId) ?? initialDay;
  const subjectSessions = state.sessions.filter(s => s.subjectId === subjectId);
  const sessions = subjectSessions.filter(s => s.mode !== "side").sort((a, b) =>
    (b.startedAt ?? b.day ?? "").localeCompare(a.startedAt ?? a.day ?? ""));
  const grouped = new Map<string | null, Session[]>();
  for (const session of sessions) {
    const id = session.lessonId ?? null;
    const group = grouped.get(id);
    if (group) group.push(session); else grouped.set(id, [session]);
  }
  function selectDay(day: ScheduledDay) {
    setSelectedId(day.id);
    setMonth(day.date);
  }
  async function assign(id: string, lessonId: string | null) {
    if (await act({ type: "session.assign", id, lessonId })) setMoving(null);
  }
  function drop(e: DragEvent, lessonId: string | null) {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData(RECORD_TYPE);
    if (sessions.some(s => s.id === id && (s.lessonId ?? null) !== lessonId)) void assign(id, lessonId);
  }
  function zone(id: string | null) {
    return {
      onDragOver: (e: DragEvent) => {
        if (!e.dataTransfer.types.includes(RECORD_TYPE)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setOver(id ?? "unassigned");
      },
      onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); },
      onDrop: (e: DragEvent) => drop(e, id),
    };
  }
  function record(s: Session) {
    const active = !!s.startedAt && !s.endedAt;
    const date = s.day ?? studyDay(s.startedAt!);
    const activity = s.activity === "review" ? "복습" : s.activity === "lecture" ? "강의" : "미분류";
    return <li key={s.id} draggable={!active && moving !== s.id} className={styles.record}
      onDragStart={e => { e.dataTransfer.setData(RECORD_TYPE, s.id); e.dataTransfer.effectAllowed = "move"; }}
      onDragEnd={() => setOver(null)}>
      <div className={styles.recordLine}>
        <GripVertical size={15} aria-hidden="true" />
        <div><strong>{activity} · {duration(sessionSeconds(s, now))}</strong>
          <small>{date} · {s.startedAt ? clockLabel(s.startedAt) : "시각 미지정"}{active && " · 진행 중"}</small>
          {s.memo && <span className={styles.memo}>{s.memo}</span>}
        </div>
        {!active && <button type="button" className="text-btn" aria-expanded={moving === s.id}
          onClick={() => setMoving(moving === s.id ? null : s.id)}>차시 배정</button>}
      </div>
      {moving === s.id && <label>이동할 차시
        <select aria-label="이동할 차시" value={s.lessonId ?? ""} onChange={e => void assign(s.id, e.target.value || null)}>
          <option value="">차시 미배정</option>
          {days.map(d => <optgroup key={d.id} label={`계획 ${d.number}일차`}>
            {d.lessons.map((l, i) => <option key={l.id} value={l.id}>{d.number}일차 · {i + 1}차시 · {l.title}</option>)}
          </optgroup>)}
        </select>
      </label>}
    </li>;
  }
  if (editor) return <PlanEditor plan={plan} today={today} subjectId={subjectId} sessions={subjectSessions}
    editDayId={editor.dayId}
    onCancel={() => setEditor(null)} onSave={async next => {
      if (!await act({ type: "plan.save", plan: next })) return false;
      if (!plan) {
        const first = schedulePlan({ ...state, plans: [...state.plans, next] }, next.subjectId)[0];
        if (first) selectDay(first);
      }
      return true;
    }} />;
  if (!plan || !selected) return <div className={styles.empty}>
    <p>이 과목의 공부 계획이 아직 없어.</p>
    <button className="primary" onClick={() => setEditor({})}><Plus size={16} />계획 만들기</button>
  </div>;
  return <>
    <div className={styles.planBar}><span>시작 {plan.startDay} · {days.length}일 과정</span>
      <button className="text-btn" onClick={() => setEditor({})}><Pencil size={15} />계획 편집</button></div>
    <PlanCalendar days={days} month={month} selected={selected.id} today={today} rests={state.rests}
      onMonth={setMonth} onSelect={selectDay} />
    <div className={styles.dayHeading}>
      <h3>계획 {selected.number}일차 <small>{selected.date}</small></h3>
      <div className="button-row"><select aria-label="계획 일차 선택" value={selected.id} onChange={e => {
        const day = days.find(d => d.id === e.target.value);
        if (day) selectDay(day);
      }}>{days.map(d => <option key={d.id} value={d.id}>{d.number}일차 · {d.date}</option>)}</select>
        <button type="button" className="text-btn" onClick={() => setEditor({ dayId: selected.id })}><Pencil size={15} />차시 편집</button></div>
    </div>
    <div className={styles.lessons}>
      {selected.lessons.length === 0 && <p className={styles.hint}>아직 등록한 차시가 없어.</p>}
      {selected.lessons.map((lesson, i) => {
        const rows = grouped.get(lesson.id) ?? [];
        const seconds = rows.reduce((sum, s) => sum + sessionSeconds(s, now), 0);
        return <section key={lesson.id} aria-label={lesson.title} data-over={over === lesson.id}
          data-done={seconds >= 1} className={styles.lesson} {...zone(lesson.id)}>
          <div className={styles.lessonTitle}><span className={styles.check} aria-label={seconds >= 1 ? "학습함" : "미학습"}>{seconds >= 1 && <Check size={15} />}</span>
            <h4><small>{i + 1}차시</small>{lesson.title}</h4><strong>{duration(seconds)}</strong></div>
          {rows.length ? <ul>{rows.map(record)}</ul> : <p>이 차시에 공부 기록을 끌어 놓아.</p>}
        </section>;
      })}
    </div>
    <div className={styles.pool} data-over={over === "unassigned"} {...zone(null)}>
      <h3>차시 미배정 기록</h3>
      {grouped.get(null)?.length ? <ul>{grouped.get(null)!.map(record)}</ul> : <p>아직 배정할 본공부 기록이 없어.</p>}
    </div>
  </>;
}

export default function StudyGoals(props: SessionViewProps) {
  const { state } = props;
  const [choice, setChoice] = useState("");
  const id = state.subjects.find(s => s.id === choice)?.id ?? state.subjects[0]?.id;
  return <section className={"panel " + styles.goals}>
    <div className="panel-top"><h2><CalendarDays size={19} />과목별 학습 계획</h2>
      {id && <select aria-label="계획 과목" value={id} onChange={e => setChoice(e.target.value)}>
        {state.subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>}
    </div>
    {id ? <SubjectGoals key={id} {...props} subjectId={id} /> :
      <div className={styles.empty}><p>학습 계획을 세울 과목을 먼저 추가해 줘.</p>
        <button className="primary" onClick={props.onManageSubjects}>과목 추가하기</button></div>}
  </section>;
}
