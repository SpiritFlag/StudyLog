"use client";

import { useEffect, useId, useRef, useState } from "react";
import { NotebookPen } from "lucide-react";
import type { Session, StudyState } from "@/lib/study";
import { dayStats, shiftDay, studyDay } from "@/lib/analytics";
import {
  clockLabel,
  dayLabel,
  dayStart,
  Dialog,
  Dot,
  duration,
  readSeoul,
  seoulInput,
  type SessionViewProps,
} from "./ui";
import styles from "./session.module.css";

type HistoryProps = SessionViewProps & {
  compact?: boolean;
  initialDay?: string;
  openCreateKey?: number;
};
type EditProps = {
  state: StudyState;
  item?: Session;
  stale?: string;
  day: string;
  now: number;
  act: SessionViewProps["act"];
  onClose: () => void;
  onSaved: (day: string) => void;
  onManageSubjects?: () => void;
};
type Modal =
  | { kind: "edit" | "memo" | "remove"; original: Session }
  | { kind: "new"; day: string }
  | null;
function fullSeconds(session: Session) {
  return session.startedAt && session.endedAt
    ? (Date.parse(session.endedAt) - Date.parse(session.startedAt)) / 1000
    : (session.minutes || 0) * 60;
}
function when(session: Session) {
  if (!session.startedAt || !session.endedAt) return "총시간으로 입력";
  const first = seoulInput(session.startedAt),
    last = seoulInput(session.endedAt);
  if (first.slice(0, 10) === last.slice(0, 10))
    return clockLabel(session.startedAt) + " – " + clockLabel(session.endedAt);
  return (
    first.slice(5, 10).replace("-", "/") +
    " " +
    clockLabel(session.startedAt) +
    " – " +
    last.slice(5, 10).replace("-", "/") +
    " " +
    clockLabel(session.endedAt)
  );
}
function RecordEditor({
  state,
  item,
  stale,
  day,
  now,
  act,
  onClose,
  onSaved,
  onManageSubjects,
}: EditProps) {
  const [mode, setMode] = useState<"duration" | "timed">(
    item?.startedAt ? "timed" : "duration",
  );
  const [subjectId, setSubject] = useState(
    item?.subjectId || state.subjects[0]?.id || "",
  );
  const [selectedDay, setDay] = useState(
    item?.day || (item?.startedAt ? studyDay(item.startedAt) : day),
  );
  const [minutes, setMins] = useState(
    item ? String(Math.max(1, Math.round(fullSeconds(item) / 60))) : "",
  );
  const defaultEnd = Math.min(now, dayStart(day) + 12 * 3600_000);
  const [start, setStart] = useState(
    seoulInput(
      item?.startedAt || Math.max(dayStart(day), defaultEnd - 30 * 60_000),
    ),
  );
  const [end, setEnd] = useState(seoulInput(item?.endedAt || defaultEnd));
  const [memo, setMemo] = useState(item?.memo || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const id = useRef<string | undefined>(item?.id);
  const save = async () => {
    if (busy || stale) return;
    setError("");
    const startedAt =
      item?.startedAt && start === seoulInput(item.startedAt)
        ? item.startedAt
        : readSeoul(start);
    const endedAt =
      item?.endedAt && end === seoulInput(item.endedAt)
        ? item.endedAt
        : readSeoul(end);
    if (
      mode === "timed" &&
      (!startedAt ||
        !endedAt ||
        Date.parse(endedAt) <= Date.parse(startedAt) ||
        Date.parse(endedAt) > Date.now())
    ) {
      setError("시작과 종료 순서, 미래 시각 입력 여부를 확인해 주세요.");
      return;
    }
    if (
      mode === "duration" &&
      (!Number.isSafeInteger(Number(minutes)) ||
        Number(minutes) < 1 ||
        Number(minutes) > 1440 ||
        !selectedDay ||
        selectedDay > studyDay(Date.now()))
    ) {
      setError("공부한 학습일과 1분에서 1,440분 사이의 시간을 입력해 주세요.");
      return;
    }
    if (!id.current) id.current = crypto.randomUUID();
    const session: Session = {
      id: id.current,
      subjectId,
      startedAt: mode === "timed" ? startedAt : null,
      endedAt: mode === "timed" ? endedAt : null,
      day: mode === "duration" ? selectedDay : null,
      minutes: mode === "duration" ? Number(minutes) : null,
      memo,
    };
    setBusy(true);
    try {
      if (await act({ type: "session.save", session }))
        onSaved(mode === "timed" ? studyDay(startedAt!) : selectedDay);
      else
        setError(
          "저장하지 못했어요. 시간이 다른 기록과 겹치는지 확인하고 다시 시도해 주세요.",
        );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title={item ? "공부 기록 수정" : "공부 기록 추가"}
      onClose={onClose}
      busy={busy}
    >
      {!state.subjects.length ? (
        <>
          <p className={styles.muted}>
            기록을 남기려면 공부할 과목을 먼저 등록해 주세요.
          </p>
          <div className={styles.dialogActions}>
            <button
              className={styles.primary}
              onClick={() => {
                onClose();
                onManageSubjects?.();
              }}
            >
              {onManageSubjects ? "과목 등록" : "확인"}
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className={styles.field}>
            과목
            <select
              required
              value={subjectId}
              onChange={(e) => setSubject(e.target.value)}
            >
              {state.categories.map((c) => (
                <optgroup label={c.name} key={c.id}>
                  {state.subjects
                    .filter((s) => s.categoryId === c.id)
                    .map((s) => (
                      <option value={s.id} key={s.id}>
                        {s.name}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>
          </label>
          <div className={styles.segment} aria-label="기록 방식">
            <button
              type="button"
              aria-pressed={mode === "duration"}
              onClick={() => setMode("duration")}
            >
              총시간 입력
            </button>
            <button
              type="button"
              aria-pressed={mode === "timed"}
              onClick={() => setMode("timed")}
            >
              시작·종료 입력
            </button>
          </div>
          {mode === "duration" ? (
            <div className={styles.fieldPair}>
              <label className={styles.field}>
                학습일
                <input
                  type="date"
                  required
                  value={selectedDay}
                  max={studyDay(Date.now())}
                  onChange={(e) => setDay(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                공부시간 (분)
                <input
                  type="number"
                  min="1"
                  max="1440"
                  step="1"
                  inputMode="numeric"
                  placeholder="40"
                  required
                  value={minutes}
                  onChange={(e) => setMins(e.target.value)}
                />
              </label>
            </div>
          ) : (
            <>
              <label className={styles.field}>
                시작 시각 <span className={styles.hint}>한국 시간</span>
                <input
                  type="datetime-local"
                  step="1"
                  required
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                종료 시각
                <input
                  type="datetime-local"
                  step="1"
                  required
                  value={end}
                  min={start}
                  max={seoulInput(Date.now())}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
            </>
          )}
          <label className={styles.field}>
            메모 <span className={styles.hint}>선택</span>
            <textarea
              value={memo}
              rows={3}
              onChange={(e) => setMemo(e.target.value)}
            />
          </label>
          {stale && (
            <p className={styles.error} role="alert">
              {stale}
            </p>
          )}
          {error && (
            <p className={styles.error} role="alert">
              {error}
            </p>
          )}
          <div className={styles.dialogActions}>
            <button
              className={styles.secondary}
              type="button"
              onClick={onClose}
              disabled={busy}
            >
              취소
            </button>
            <button className={styles.primary} disabled={busy || !!stale}>
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
function MemoDialog({
  item,
  name,
  stale,
  act,
  onClose,
}: {
  item: Session;
  name: string;
  stale: string;
  act: SessionViewProps["act"];
  onClose: () => void;
}) {
  const [memo, setMemo] = useState(item.memo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit() {
    if (busy || stale) return;
    setBusy(true);
    try {
      if (await act({ type: "session.memo", id: item.id, memo })) onClose();
      else setError("메모를 저장하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={name + " 공부 메모"} onClose={onClose} busy={busy}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className={styles.field}>
          메모
          <textarea
            rows={5}
            autoFocus
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
          />
        </label>
        {error && (
          <p className={styles.error} role="alert">
            {error}
          </p>
        )}
        {stale && (
          <p className={styles.error} role="alert">
            {stale}
          </p>
        )}
        <div className={styles.dialogActions}>
          <button
            className={styles.secondary}
            disabled={busy}
            type="button"
            onClick={onClose}
          >
            취소
          </button>
          <button disabled={busy || !!stale} className={styles.primary}>
            저장
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function HistoryView({
  state,
  act,
  now,
  compact = false,
  initialDay,
  openCreateKey = 0,
  onManageSubjects,
}: HistoryProps) {
  const today = studyDay(now),
    dateId = useId();
  const [dayOverride, setDay] = useState(initialDay || "");
  const day = compact ? today : dayOverride || today;
  const [modal, setModal] = useState<Modal>(null);
  const [deleting, setDeleting] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const previousKey = useRef(openCreateKey);
  useEffect(() => {
    if (openCreateKey !== previousKey.current) {
      previousKey.current = openCreateKey;
      setModal({ kind: "new", day });
    }
  }, [openCreateKey, day]);
  const stats = dayStats(state, day, now);
  const sessions = stats.sessions
    .filter((s) => (s.startedAt && s.endedAt) || s.day)
    .sort((a, b) => (b.startedAt || "").localeCompare(a.startedAt || ""));
  const currentItem = modal && "original" in modal ? modal.original : undefined;
  const latestItem =
    currentItem && state.sessions.find((s) => s.id === currentItem.id);
  let stale = "";
  if (currentItem) {
    if (!latestItem)
      stale =
        "다른 기기에서 이 기록을 삭제했어요. 창을 닫고 기록 목록을 확인해 주세요.";
    else if (
      (Object.keys(currentItem) as (keyof Session)[]).some(
        (key) => currentItem[key] !== latestItem[key],
      )
    ) {
      stale =
        "다른 기기에서 이 기록을 수정했어요. 창을 닫고 최신 기록을 다시 열어 주세요.";
    }
  }
  const currentName =
    state.subjects.find((s) => s.id === currentItem?.subjectId)?.name || "과목";
  const close = () => {
    setModal(null);
    setRemoveError("");
  };
  const remove = async () => {
    if (!currentItem || deleting || stale) return;
    setDeleting(true);
    try {
      if (await act({ type: "session.delete", id: currentItem.id })) close();
      else setRemoveError("삭제하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setDeleting(false);
    }
  };
  return (
    <section
      className={styles.historyPanel}
      aria-label={compact ? "오늘의 공부내역" : "공부 기록"}
    >
      <div className={styles.panelTitle}>
        <h2>
          {compact ? "오늘의 공부내역" : "날짜별 공부내역"}{" "}
          <span className={styles.count}>{sessions.length}</span>
        </h2>
        {!compact && (
          <button
            className={styles.textButton}
            type="button"
            onClick={() => setModal({ kind: "new", day })}
          >
            ＋ 기록 추가
          </button>
        )}
      </div>
      {!compact && (
        <div className={styles.historyNav}>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => setDay(shiftDay(day, -1))}
            aria-label="이전 학습일"
          >
            ‹
          </button>
          <label htmlFor={dateId} className={styles.dateLabel}>
            <span>{dayLabel(day)}</span>
            <input
              aria-label="학습일 선택"
              id={dateId}
              type="date"
              value={day}
              max={today}
              onChange={(e) => {
                if (e.target.value) setDay(e.target.value);
              }}
            />
          </label>
          <button
            type="button"
            className={styles.iconButton}
            onClick={() => setDay(shiftDay(day, 1))}
            disabled={day >= today}
            aria-label="다음 학습일"
          >
            ›
          </button>
          {day !== today && (
            <button
              type="button"
              className={styles.textButton}
              onClick={() => setDay("")}
            >
              오늘
            </button>
          )}
        </div>
      )}
      {sessions.length ? (
        <ul className={styles.historyList}>
          {sessions.map((item) => {
            const subject = state.subjects.find((s) => s.id === item.subjectId);
            const category = state.categories.find(
              (c) => c.id === subject?.categoryId,
            );
            const seconds = fullSeconds(item);
            const daySeconds =
              item.startedAt && item.endedAt
                ? (Math.min(
                    Date.parse(item.endedAt),
                    dayStart(day) + 86400_000,
                  ) -
                    Math.max(Date.parse(item.startedAt), dayStart(day))) /
                  1000
                : seconds;
            return (
              <li className={styles.historyItem} key={item.id}>
                <div className={styles.historyFirst}>
                  <Dot color={subject?.color || "#adbaaf"} />
                  <strong>{subject?.name || "과목"}</strong>
                  <time className={styles.historyDuration}>
                    {duration(seconds)}
                  </time>
                </div>
                <div className={styles.rowDetails}>
                  {category?.name && <span>{category.name} · </span>}
                  {when(item)}
                  {daySeconds < seconds && (
                    <span> · 이 학습일 {duration(daySeconds)}</span>
                  )}
                </div>
                {item.memo && <p className={styles.memo}>{item.memo}</p>}
                <div className={styles.rowActions}>
                  <button
                    type="button"
                    onClick={() => setModal({ kind: "memo", original: item })}
                  >
                    {item.memo ? "메모 편집" : "메모 쓰기"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal({ kind: "edit", original: item })}
                  >
                    수정
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal({ kind: "remove", original: item })}
                  >
                    삭제
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className={styles.historyEmpty}>
          <span aria-hidden="true" className={styles.emptyGlyph}>
            <NotebookPen size={17} strokeWidth={1.5} />
          </span>
          <strong>
            {compact ? "아직 마친 공부가 없어요." : "이날 마친 공부가 없어요."}
          </strong>
          <p>종료한 공부와 직접 추가한 기록이 여기에 모여요.</p>
        </div>
      )}
      {modal?.kind === "new" && (
        <RecordEditor
          day={modal.day}
          now={now}
          state={state}
          act={act}
          onClose={close}
          onManageSubjects={onManageSubjects}
          onSaved={(saved) => {
            if (!compact) setDay(saved);
            close();
          }}
        />
      )}
      {currentItem && modal?.kind === "edit" && (
        <RecordEditor
          key={currentItem.id}
          item={currentItem}
          stale={stale}
          day={day}
          now={now}
          state={state}
          act={act}
          onClose={close}
          onSaved={(saved) => {
            if (!compact) setDay(saved);
            close();
          }}
        />
      )}
      {currentItem && modal?.kind === "memo" && (
        <MemoDialog
          item={currentItem}
          stale={stale}
          name={currentName}
          act={act}
          onClose={close}
        />
      )}
      {currentItem && modal?.kind === "remove" && (
        <Dialog
          title="이 공부 기록을 삭제할까요?"
          onClose={close}
          busy={deleting}
        >
          <p className={styles.muted}>
            {currentName} · {duration(fullSeconds(currentItem))}. 이 기록과
            메모가 함께 삭제돼요.
          </p>
          {stale && (
            <p className={styles.error} role="alert">
              {stale}
            </p>
          )}
          {removeError && (
            <p className={styles.error} role="alert">
              {removeError}
            </p>
          )}
          <div className={styles.dialogActions}>
            <button
              type="button"
              className={styles.secondary}
              disabled={deleting}
              onClick={close}
            >
              취소
            </button>
            <button
              type="button"
              className={styles.danger}
              disabled={deleting || !!stale}
              onClick={() => void remove()}
            >
              삭제
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
