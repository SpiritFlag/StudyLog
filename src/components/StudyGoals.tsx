"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Pencil, Plus, X } from "lucide-react";
import { DAY_MS, periodBounds, studyDay } from "@/lib/dates";
import { schedulePlan, type ScheduledDay } from "@/lib/plans";
import type { Lesson, PlanDay, Session, Subject, SubjectPlan } from "@/lib/study";
import { dayLabel, Dialog, type SessionViewProps } from "./session/ui";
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

interface CalendarEntry {
  subject: Subject;
  day: ScheduledDay;
}

function PlanCalendar({ byDate, selected, today, rests, onSelect }: {
  byDate: Map<string, CalendarEntry[]>;
  selected: string;
  today: string;
  rests: SessionViewProps["state"]["rests"];
  onSelect: (date: string) => void;
}) {
  const { startDay, endDay } = periodBounds(selected, "month");
  const startMs = Date.parse(startDay + "T00:00:00Z");
  const offset = (new Date(startMs).getUTCDay() + 6) % 7;
  const count = Math.ceil((offset + Number(endDay.slice(8))) / 7) * 7;
  const cells = [];
  for (let index = 0; index < count; index++) {
    const iso = new Date(startMs + (index - offset) * DAY_MS).toISOString();
    if (iso[0] === "+" || iso[0] === "-") {
      cells.push(<span key={index} />);
      continue;
    }
    const date = iso.slice(0, 10);
    const entries = byDate.get(date) ?? [];
    const isRest = rests.some(r => r.startDay <= date && date <= r.endDay);
    const labels = entries.map(({ subject, day }) => `${subject.name} ${day.number}일차`);
    cells.push(<button key={date} type="button" className={styles.cell}
      data-outside={date.slice(0, 7) !== startDay.slice(0, 7)} data-today={date === today}
      aria-pressed={date === selected} aria-label={[date, ...labels, ...(isRest ? ["휴식"] : [])].join(" ")}
      onClick={() => onSelect(date)}>
      <span className={styles.dateNumber}>{Number(date.slice(8))}</span>
      {entries.map(({ subject, day }, i) => <span key={day.id} className={styles.event}
        style={{ "--subject-color": subject.color } as CSSProperties}>{labels[i]}</span>)}
      {isRest && <small>휴식</small>}
    </button>);
  }
  function changeMonth(offset: number) {
    const next = periodBounds(selected, "month", offset);
    onSelect(next.startDay <= today && today <= next.endDay ? today : next.startDay);
  }
  return <div className={styles.calendar}>
    <div className={styles.monthNav}>
      <button type="button" className="icon-btn" aria-label="이전 달" disabled={startDay === "0000-01-01"} onClick={() => changeMonth(-1)}><ChevronLeft size={18} /></button>
      <strong>{Number(startDay.slice(0, 4))}년 {Number(startDay.slice(5, 7))}월</strong>
      <button type="button" className="icon-btn" aria-label="다음 달" disabled={startDay === "9999-12-01"} onClick={() => changeMonth(1)}><ChevronRight size={18} /></button>
    </div>
    <div className={styles.grid}>
      {["월","화","수","목","금","토","일"].map(d => <span className={styles.weekday} key={d}>{d}</span>)}
      {cells}
    </div>
  </div>;
}

type PlanEdit = { subjectId: string; dayId?: string };
type PlanChoice = "create" | "edit";

export default function StudyGoals({ state, act, now, onManageSubjects }: SessionViewProps) {
  const today = studyDay(now);
  const [date, setDate] = useState<string | null>(null);
  const selected = date ?? today;
  const [editor, setEditor] = useState<PlanEdit | null>(null);
  const [choice, setChoice] = useState<PlanChoice | null>(null);
  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEntry[]>();
    for (const subject of state.subjects) {
      for (const day of schedulePlan(state, subject.id)) {
        const entry = { subject, day };
        const entries = map.get(day.date);
        if (entries) entries.push(entry); else map.set(day.date, [entry]);
      }
    }
    return map;
  }, [state]);
  const entries = byDate.get(selected) ?? [];
  const plannedIds = new Set(state.plans.map(plan => plan.subjectId));
  const planned = state.subjects.filter(s => plannedIds.has(s.id));
  const available = state.subjects.filter(s => !plannedIds.has(s.id));
  const editingSubject = state.subjects.find(s => s.id === editor?.subjectId);
  function chooseSubject(kind: PlanChoice) {
    const options = kind === "create" ? available : planned;
    if (options.length === 1) setEditor({ subjectId: options[0].id });
    else setChoice(kind);
  }
  if (editor && editingSubject) {
    const plan = state.plans.find(p => p.subjectId === editingSubject.id);
    const dayIndex = plan?.days.findIndex(day => day.id === editor.dayId) ?? -1;
    return <section className={"panel " + styles.goals}>
      <div className="panel-top"><h2><CalendarDays size={19} />{editingSubject.name} · {dayIndex >= 0 ? `${dayIndex + 1}일차 차시 편집` : plan ? "계획 편집" : "계획 만들기"}</h2></div>
      <PlanEditor key={editingSubject.id} plan={plan} today={selected} subjectId={editingSubject.id}
        sessions={state.sessions.filter(s => s.subjectId === editingSubject.id)} editDayId={editor.dayId}
        onCancel={() => setEditor(null)} onSave={async next => {
          if (!await act({ type: "plan.save", plan: next })) return false;
          const selectedId = editor.dayId ?? entries.find(e => e.subject.id === next.subjectId)?.day.id;
          const schedule = schedulePlan({ ...state, plans: [next] }, next.subjectId);
          const focus = schedule.find(d => d.id === selectedId) ?? schedule[0];
          if (focus) setDate(focus.date);
          return true;
        }} />
    </section>;
  }
  return <section className={"panel " + styles.goals}>
    <div className={"panel-top " + styles.toolbar}><h2><CalendarDays size={19} />학습 계획</h2>
      <div className="button-row">
        {planned.length > 0 && <button type="button" className="text-btn" onClick={() => chooseSubject("edit")}><Pencil size={15} />계획 편집</button>}
        {available.length > 0 && <button type="button" className="subtle-btn" onClick={() => chooseSubject("create")}><Plus size={16} />계획 만들기</button>}
        {state.subjects.length === 0 && <button type="button" className="subtle-btn" onClick={onManageSubjects}><Plus size={16} />과목 추가하기</button>}
      </div>
    </div>
    <PlanCalendar byDate={byDate} selected={selected} today={today} rests={state.rests} onSelect={setDate} />
    <div className={styles.detail}>
      <h3>{dayLabel(selected)}</h3>
      {entries.length === 0 && <p className={styles.hint}>이날 예정된 학습 계획이 없어.</p>}
      {entries.map(({ subject, day }) => <section key={day.id}
        className={styles.dayPlan} aria-label={`${subject.name} ${day.number}일차`}>
        <div className={styles.dayHeading}>
          <h4><span aria-hidden="true" className={styles.subjectDot} style={{ background: subject.color }} />{subject.name} {day.number}일차</h4>
          <button type="button" className="text-btn" onClick={() => setEditor({ subjectId: subject.id, dayId: day.id })}><Pencil size={15} />차시 편집</button>
        </div>
        {day.lessons.length > 0 ? <ol className={styles.lessons}>
          {day.lessons.map((lesson, i) => <li key={lesson.id}><span>{i + 1}차시</span>{lesson.title}</li>)}
        </ol> : <p className={styles.hint}>아직 등록한 차시가 없어.</p>}
      </section>)}
    </div>
    {choice && <Dialog title={choice === "create" ? "계획을 만들 과목" : "계획을 편집할 과목"} onClose={() => setChoice(null)}>
      <div className={styles.subjectChoices}>
        {(choice === "create" ? available : planned).map(subject => <button key={subject.id} type="button" className="subtle-btn"
          onClick={() => { setEditor({ subjectId: subject.id }); setChoice(null); }}>
          <span aria-hidden="true" className={styles.subjectDot} style={{ background: subject.color }} />{subject.name}
        </button>)}
      </div>
    </Dialog>}
  </section>;
}
