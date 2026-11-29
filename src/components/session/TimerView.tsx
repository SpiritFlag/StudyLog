"use client";

import { useState } from "react";
import { Clock3, Square } from "lucide-react";
import { activeSession, type Session } from "@/lib/study";
import { dayStats, studyDay } from "@/lib/analytics";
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

export function TimerView({
  state,
  act,
  now,
  onManageSubjects,
}: SessionViewProps) {
  const active = activeSession(state);
  const subject = state.subjects.find((s) => s.id === active?.subjectId);
  const category = state.categories.find((c) => c.id === subject?.categoryId);
  const stats = dayStats(state, studyDay(now), now);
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
  const change = async (subjectId: string) => {
    if (busy) return;
    setBusy(true);
    try {
      const id = crypto.randomUUID();
      if (active)
        await act({ type: "timer.switch", id, subjectId, activeId: active.id });
      else await act({ type: "timer.start", id, subjectId });
    } finally {
      setBusy(false);
    }
  };
  const firstCategory =
    category?.id ||
    state.categories.find((c) =>
      state.subjects.some((s) => s.categoryId === c.id),
    )?.id;
  const groups = state.categories
    .map((c) => ({
      category: c,
      subjects: state.subjects.filter(
        (s) => s.categoryId === c.id && s.id !== subject?.id,
      ),
    }))
    .filter((group) => group.subjects.length);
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
          <div
            className={styles.timerDigits}
            aria-label={"이번 공부 " + duration(elapsed)}
          >
            {digits(elapsed)}
          </div>
          {active && subject ? (
            <div className={styles.nowSubject}>
              <Dot color={subject.color} />
              <span className={styles.subjectInfo}>
                <span>{category?.name} · {subject.name}</span>
                {stats.subjectSeconds[subject.id] > 0 && <small className={styles.subjectToday}>이 과목 오늘 {duration(stats.subjectSeconds[subject.id])}</small>}
              </span>
              <button
                className={styles.stopButton}
                type="button"
                disabled={busy}
                onClick={() => setStop({ id: active.id, at: Date.now() })}
              >
                <Square size={9} fill="currentColor" aria-hidden="true" /> 종료
              </button>
            </div>
          ) : (
            <div className={styles.idleCaption}>
              과목을 선택해 공부를 시작하세요.
            </div>
          )}
        </div>
        <div className={styles.landscape}>
          <TrackScene
            color={subject?.color || "#e3f99e"}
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
      <div className={styles.subjectsPanel}>
        <div className={styles.panelTitle}>
          <h2>{active ? "다른 과목 이어서 공부하기" : "공부할 과목"}</h2>
          {onManageSubjects && state.subjects.length > 0 && (
            <button
              type="button"
              className={styles.textButton}
              onClick={onManageSubjects}
            >
              과목 관리 <span aria-hidden="true">↗</span>
            </button>
          )}
        </div>
        {!state.subjects.length ? (
          <div className={styles.emptyStart}>
            <div>
              <strong>첫 과목을 등록해 보세요.</strong>
              <span>과목을 등록하면 여기서 바로 타이머를 켤 수 있어요.</span>
            </div>
            {onManageSubjects && (
              <button
                type="button"
                className={styles.primary}
                onClick={onManageSubjects}
              >
                과목 등록
              </button>
            )}
          </div>
        ) : !groups.length ? (
          <p className={styles.muted}>현재 과목을 공부하고 있어요.</p>
        ) : (
          <div className={styles.categoryGroups} key={firstCategory}>
            {groups.map(({ category: c, subjects }) => (
              <details
                key={c.id}
                className={styles.group}
                open={c.id === firstCategory}
              >
                <summary>
                  <span className={styles.chevron} aria-hidden="true">
                    ›
                  </span>
                  {c.name}
                  <span className={styles.count}>{subjects.length}</span>
                </summary>
                <div className={styles.subjectGrid}>
                  {subjects.map((s) => (
                    <button
                      key={s.id}
                      disabled={busy}
                      type="button"
                      className={styles.subjectTile}
                      onClick={() => void change(s.id)}
                      aria-label={s.name + " " + (active ? "전환" : "시작")}
                      aria-describedby={stats.subjectSeconds[s.id] > 0 ? "subject-today-" + s.id : undefined}
                    >
                      <Dot color={s.color} />
                      <span className={styles.subjectInfo}>
                        <strong>{s.name}</strong>
                        {stats.subjectSeconds[s.id] > 0 && <small className={styles.subjectToday} id={"subject-today-" + s.id}>오늘 {duration(stats.subjectSeconds[s.id])}</small>}
                      </span>
                      <span className={styles.subjectAction}>
                        {active ? "전환" : "시작"}{" "}
                        <span aria-hidden="true">▸</span>
                      </span>
                    </button>
                  ))}
                </div>
              </details>
            ))}
          </div>
        )}
      </div>
      {active && stop?.id === active.id && (
        <StopDialog
          session={active}
          name={subject?.name || "과목"}
          candidate={stop.at}
          act={act}
          onClose={() => setStop(null)}
        />
      )}
    </section>
  );
}
