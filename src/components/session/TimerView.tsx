"use client";

import { useMemo, useState } from "react";
import { Clock3, Square } from "lucide-react";
import { activeSession, type Session } from "@/lib/study";
import { activityLabels, dayStats, studyDay } from "@/lib/analytics";
import { lessonSeconds, schedulePlan } from "@/lib/plans";
import { newSelection, recentSubject, sessionSelection, StudyFields, SubjectOptions, type StudySelection } from "./SessionFields";
import { TrackScene } from "./TrackScene";
import { buildTrackData } from "./trackData";
import {
  Dialog,
  Dot,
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
}: {
  session: Session;
  name: string;
  candidate: number;
  act: SessionViewProps["act"];
  onClose: () => void;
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
      if (await act({ type: "timer.stop", id: session.id, endedAt })) onClose();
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

export function TimerView(props: SessionViewProps) {
  const active = activeSession(props.state);
  return <TimerWorkspace key={active?.id ?? "idle"} {...props} />;
}

function TimerWorkspace({
  state,
  act,
  now,
  onManageSubjects,
}: SessionViewProps) {
  const active = activeSession(state);
  const today = studyDay(now);
  const stats = dayStats(state, today, now);
  const defaultSelection = useMemo(() => active
    ? sessionSelection(active)
    : newSelection(state, recentSubject(state), today), [active, state, today]);
  const [draft, setDraft] = useState<StudySelection | null>(null);
  const selection = draft ?? defaultSelection;
  const subject = state.subjects.find((s) => s.id === selection.subjectId);
  const runningSubject = state.subjects.find((s) => s.id === active?.subjectId);
  const currentGoal = useMemo(() => schedulePlan(state, selection.subjectId).find((day) => day.date === today),
    [state, selection.subjectId, today]);
  const totals = currentGoal?.lessons.map((lesson) => ({ ...lesson, seconds: lessonSeconds(state, lesson.id, now) })) ?? [];
  const sameActivity = !!active && selection.subjectId === active.subjectId && selection.activity === defaultSelection.activity;
  const runningMain = sameActivity && defaultSelection.mode === "main"
    && selection.planDayId === defaultSelection.planDayId && selection.lessonId === defaultSelection.lessonId;
  const runningSide = sameActivity && defaultSelection.mode === "side";
  const goalSeconds = stats.goalMinutes * 60;
  const remaining = goalSeconds - stats.seconds;
  const goalDifference = remaining >= 60
    ? duration(Math.ceil(remaining / 60) * 60)
    : remaining > 0 ? Math.ceil(remaining) + "초" : duration(-remaining);
  const progress = goalSeconds ? stats.seconds / goalSeconds : 0;
  const track = buildTrackData(stats, state.subjects, now);
  const [stop, setStop] = useState<{ id: string; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const elapsed = active?.startedAt
    ? Math.max(0, (now - Date.parse(active.startedAt)) / 1000)
    : 0;
  const change = async (mode: StudySelection["mode"]) => {
    if (busy || !subject || (mode === "main" ? runningMain : runningSide)) return;
    const next = mode === "main" ? { ...selection, mode } : { ...selection, mode, planDayId: null, lessonId: null };
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      if (active) await act({ type: "timer.switch", id, ...next, activeId: active.id });
      else await act({ type: "timer.start", id, ...next });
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
                onChange={(e) => setDraft(newSelection(state, e.target.value, today))}>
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
                <span>{runningSubject.name} · {activityLabels[active.activity ?? "unspecified"]} · {active.mode === "side" ? "틈공부" : "본공부"}</span>
                <small className={styles.subjectToday}>이 과목 오늘 {duration(stats.subjectSeconds[runningSubject.id] ?? 0)}</small>
              </span>
              <button className={styles.stopButton} type="button" disabled={busy}
                onClick={() => setStop({ id: active.id, at: Date.now() })}>
                <Square size={9} fill="currentColor" aria-hidden="true" /> 종료
              </button>
            </div>
          )}
        </div>
        <div className={styles.landscape}>
          <TrackScene
            color={runningSubject?.color ?? subject?.color ?? "#e3f99e"}
            running={!!active}
            progress={progress}
            goal={goalSeconds > 0}
            segments={track.timed}
            untimedShare={track.untimedShare}
            freeSeconds={stats.seconds}
          />
          <div className={styles.trackCaption}>
            <span className={styles.trackLegend}>오늘의 트랙</span>
            <strong>
              {stats.rest
                ? "휴식일"
                : goalSeconds
                  ? Math.floor(progress * 100) + "%"
                  : "목표 시작 전"}
            </strong>
            {track.untimedSeconds > 0 && (
              <span
                className={styles.untimedKey}
                title="시각을 지정하지 않은 기록의 누적 기여"
              >
                시각 미지정 {duration(track.untimedSeconds)}
              </span>
            )}
          </div>
          <div className={styles.trackStats}>
            <div>
              <span>오늘 누적</span>
              <strong>{duration(stats.seconds)}</strong>
            </div>
            <div>
              <span>오늘 목표</span>
              <strong>
                {goalSeconds
                  ? duration(goalSeconds)
                  : stats.rest
                    ? "0시간"
                    : "—"}
              </strong>
            </div>
            <div>
              <span>
                {stats.rest
                  ? "남은 목표"
                  : goalSeconds && progress >= 1
                    ? "목표 초과"
                    : "남은 목표"}
              </span>
              <strong>
                {stats.rest
                  ? "—"
                  : goalSeconds
                    ? goalDifference
                    : "—"}
              </strong>
            </div>
          </div>
        </div>
      </div>
      {subject ? (
        <div className={styles.subjectsPanel}>
          <StudyFields state={state} selection={selection} onChange={setDraft} chooseMode={false} />
          <div className={styles.startActions}>
            <button type="button" className={styles.primary} onClick={() => void change("main")} disabled={busy || runningMain}>
              {active ? runningMain ? "본공부 중" : "본공부로 전환" : "본공부 시작"}
            </button>
            <button type="button" className={styles.secondary} onClick={() => void change("side")} disabled={busy || runningSide}>
              {active ? runningSide ? "틈공부 중" : "틈공부로 전환" : "틈공부 시작"}
            </button>
            {onManageSubjects && <button type="button" className={styles.textButton} onClick={onManageSubjects}>과목 관리</button>}
          </div>
          <div className={styles.dailyLessons}>
            <div className={styles.panelTitle}>
              <h2>{subject.name} · 오늘의 차시 목표</h2>
              {currentGoal && <span>{currentGoal.number}일차{totals.length > 0 && ` · ${totals.filter((lesson) => lesson.seconds >= 1).length}/${totals.length}차시`}</span>}
            </div>
            {totals.length ? (
              <ul>
                {totals.map((lesson) => (
                  <li key={lesson.id}>
                    <button type="button" onClick={() => setDraft({ ...selection, planDayId: currentGoal!.id, lessonId: lesson.id })}
                      aria-pressed={selection.lessonId === lesson.id}>
                      <span className={styles.lessonMark} aria-label={lesson.seconds >= 1 ? "학습함" : "미학습"}>{lesson.seconds >= 1 ? "✓" : "○"}</span>
                      <span>{lesson.title}</span><small>{duration(lesson.seconds)}</small>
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
        />
      )}
    </section>
  );
}
