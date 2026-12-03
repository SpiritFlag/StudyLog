"use client";

import { useMemo, useState } from "react";
import { Clock3, Square } from "lucide-react";
import { activeSession, type Session } from "@/lib/study";
import { dayStats, lessonSecondsOnDay, shiftDay, studyDay, studyKind, studyKindLabels } from "@/lib/analytics";
import { lessonSeconds, schedulePlanPlacements } from "@/lib/plans";
import { newSelection, PlanFields, sessionSelection, SubjectOptions, todaySubject, type StudySelection } from "./SessionFields";
import { WeekCard } from "../Stats";
import {
  Dialog,
  Dot,
  dayLabel,
  digits,
  duration,
  readSeoul,
  seoulInput,
  type SessionViewProps,
} from "./ui";
import styles from "./session.module.css";

function StopDialog({
  session,
  name,
  candidate,
  act,
  onClose,
  onStopped,
}: {
  session: Session;
  name: string;
  candidate: number;
  act: SessionViewProps["act"];
  onClose: () => void;
  onStopped: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState(seoulInput(candidate));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const endedAt =
    editing && input !== seoulInput(candidate)
      ? readSeoul(input)
      : new Date(candidate).toISOString();
  const start = Date.parse(session.startedAt!);
  const end = endedAt ? Date.parse(endedAt) : NaN;
  const valid = Number.isFinite(end) && end > start && end <= Date.now();
  async function stop() {
    if (!valid || !endedAt || busy) return;
    setBusy(true);
    try {
      if (await act({ type: "timer.stop", id: session.id, endedAt })) onStopped();
      else
        setError(
          "종료를 저장하지 못했어요. 연결과 시각을 확인한 뒤 다시 시도해 주세요.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={name + " 공부를 종료할까요?"} onClose={onClose} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void stop();
        }}
      >
        <div className={styles.confirmDuration}>
          <span>이번 공부</span>
          <strong>
            {Number.isFinite(end) ? duration((end - start) / 1000) : "—"}
          </strong>
        </div>
        {editing && (
          <label className={styles.field}>
            종료 시각 <span className={styles.hint}>한국 시간</span>
            <input
              type="datetime-local"
              step="1"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              required
              min={seoulInput(start)}
              max={seoulInput(Date.now())}
              autoFocus
            />
          </label>
        )}
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {!valid && (
          <p role="status" className={styles.error}>
            종료 시각은 시작 이후부터 현재 시각까지 선택할 수 있어요.
          </p>
        )}
        <div className={styles.dialogActions}>
          {!editing && (
            <button
              type="button"
              className={styles.secondary}
              onClick={() => setEditing(true)}
            >
              수정
            </button>
          )}
          <button className={styles.primary} disabled={!valid || busy}>
            {busy ? "저장 중…" : editing ? "수정한 시간으로 종료" : "확인"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

const timerKinds = ["lecture", "review", "side"] as const;
type TimerKind = typeof timerKinds[number];

export function TimerView({
  state,
  act,
  now,
  onManageSubjects,
  onMore,
}: SessionViewProps & { onMore: () => void }) {
  const active = activeSession(state);
  const today = studyDay(now);
  const stats = dayStats(state, today, now);
  const defaultSelection = useMemo(() => active && active.mode !== "side"
    ? sessionSelection(active)
    : newSelection(state, active?.subjectId ?? todaySubject(state, today), today), [active, state, today]);
  // A remote timer switch or new study day takes precedence over a local selection.
  const activeId = active?.id ?? null;
  const [draft, setDraft] = useState<{ today: string; activeId: string | null; choice: StudySelection } | null>(null);
  const selection = draft && draft.today === today && draft.activeId === activeId
    && state.subjects.some((subject) => subject.id === draft.choice.subjectId) ? draft.choice : defaultSelection;
  function select(choice: StudySelection, forTimer = activeId) {
    setDraft({ today, activeId: forTimer, choice });
  }
  const subject = state.subjects.find((s) => s.id === selection.subjectId);
  const runningSubject = state.subjects.find((s) => s.id === active?.subjectId);
  const currentGoal = useMemo(() => schedulePlanPlacements(state, selection.subjectId).find((day) => day.date === today),
    [state, selection.subjectId, today]);
  const sourceDay = currentGoal?.repeatedFrom;
  const sourceLabel = sourceDay && (sourceDay === shiftDay(today, -1) ? "어제" : dayLabel(sourceDay));
  const previousSeconds = sourceDay ? lessonSecondsOnDay(state, sourceDay, now) : undefined;
  const todaySeconds = sourceDay ? lessonSecondsOnDay(state, today, now) : undefined;
  const totals = currentGoal?.lessons.map((lesson) => ({
    ...lesson,
    seconds: todaySeconds ? todaySeconds.get(lesson.id) ?? 0 : lessonSeconds(state, lesson.id, now),
    previous: previousSeconds?.get(lesson.id) ?? 0,
  })) ?? [];
  function isRunning(kind: TimerKind) {
    return !!active && active.subjectId === selection.subjectId && studyKind(active) === kind
      && (kind === "side" || ((active.planDayId ?? null) === selection.planDayId && (active.lessonId ?? null) === selection.lessonId));
  }
  const [stop, setStop] = useState<{ id: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const elapsed = active?.startedAt
    ? Math.max(0, (now - Date.parse(active.startedAt)) / 1000)
    : 0;
  const change = async (kind: TimerKind) => {
    if (busy || !subject || isRunning(kind)) return;
    const next: StudySelection = kind === "side"
      ? { subjectId: subject.id, mode: "side", activity: "unspecified", planDayId: null, lessonId: null }
      : { ...selection, mode: "main", activity: kind };
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      const saved = active
        ? await act({ type: "timer.switch", id, ...next, activeId: active.id })
        : await act({ type: "timer.start", id, ...next });
      if (saved) select(selection, id);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className={styles.timerSection} aria-label="공부 타이머">
      <div className={styles.hero}>
        <div className={styles.timerCell}>
          <div className={styles.timerTop}>
            <Clock3
              className={styles.timerIcon}
              size={17}
              strokeWidth={1.8}
              aria-hidden="true"
            />
            <span>공부 타이머</span>
            <span className={active ? styles.runningPill : styles.idlePill}>
              <i />
              {active ? "진행 중" : "대기 중"}
            </span>
          </div>
          {subject && (
            <label className={styles.subjectPicker}>
              <span>오늘의 과목</span>
              <select aria-label="오늘의 과목" value={subject.id} disabled={busy}
                onChange={(e) => select(newSelection(state, e.target.value, today))}>
                <SubjectOptions state={state} />
              </select>
            </label>
          )}
          <div
            className={styles.timerDigits}
            aria-label={"이번 공부 " + duration(elapsed)}
          >
            {digits(elapsed)}
          </div>
          {active && runningSubject && (
            <div className={styles.nowSubject}>
              <Dot color={runningSubject.color} />
              <span className={styles.subjectInfo}>
                <span>{runningSubject.name} · {studyKindLabels[studyKind(active)]}</span>
                <small className={styles.subjectToday}>이 과목 오늘 {duration(stats.subjectSeconds[runningSubject.id] ?? 0)}</small>
              </span>
              <button className={styles.stopButton} type="button" disabled={busy}
                onClick={() => setStop({ id: active.id, at: Date.now() })}>
                <Square size={9} fill="currentColor" aria-hidden="true" /> 종료
              </button>
            </div>
          )}
        </div>
        <WeekCard state={state} now={now} onMore={onMore} />
      </div>
      {subject ? (
        <div className={styles.subjectsPanel}>
          <div className={styles.timerControls}>
            <div className={styles.startActions} role="group" aria-label="타이머 학습 유형">
              {timerKinds.map((kind) => {
                const running = isRunning(kind);
                return <button key={kind} type="button" aria-pressed={running} disabled={busy || running}
                  title={studyKindLabels[kind] + (active ? "로 전환" : " 시작")}
                  onClick={() => void change(kind)}>{studyKindLabels[kind]}</button>;
              })}
            </div>
            <div className={styles.studyFields}>
              <PlanFields state={state} selection={selection} placement={currentGoal} onChange={select} />
            </div>
            {onManageSubjects && <button type="button" className={styles.textButton} onClick={onManageSubjects}>과목 관리</button>}
          </div>
          <div className={styles.dailyLessons}>
            <div className={styles.panelTitle}>
              <h2>{subject.name} · 오늘의 차시 목표</h2>
              {currentGoal && <span>{currentGoal.number}일차{sourceDay && " · 이어서"}{totals.length > 0 && ` · ${totals.filter((lesson) => lesson.seconds >= 1).length}/${totals.length}차시`}</span>}
            </div>
            {totals.length ? (
              <ul>
                {totals.map((lesson) => (
                  <li key={lesson.id}>
                    <button type="button" onClick={() => select({ ...selection, planDayId: currentGoal!.id, lessonId: lesson.id })}
                      aria-pressed={selection.lessonId === lesson.id}>
                      <span className={styles.lessonMark} aria-label={lesson.seconds >= 1 ? "학습함" : "미학습"}>{lesson.seconds >= 1 ? "✓" : "○"}</span>
                      <span>{lesson.title}</span>
                      <small>{sourceDay && "오늘 "}{duration(lesson.seconds)}
                        {sourceLabel && lesson.previous >= 1 && <><br />{sourceLabel} {duration(lesson.previous)} 공부</>}
                      </small>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className={styles.muted}>{currentGoal ? "오늘 계획에 아직 등록한 차시가 없어요." : "오늘 예정된 차시가 없어요."}</p>}
          </div>
        </div>
      ) : (
        <div className={styles.subjectsPanel}>
          <div className={styles.emptyStart}>
            <strong>첫 과목을 등록해 보세요.</strong>
            {onManageSubjects && <button type="button" className={styles.primary} onClick={onManageSubjects}>과목 등록</button>}
          </div>
        </div>
      )}
      {active && stop?.id === active.id && (
        <StopDialog
          session={active}
          name={runningSubject?.name || "과목"}
          candidate={stop.at}
          act={act}
          onClose={() => setStop(null)}
          onStopped={() => { select(selection, null); setStop(null); }}
        />
      )}
    </section>
  );
}
