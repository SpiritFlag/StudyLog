"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { StudyAction, StudyState } from "@/lib/study";
import styles from "./session.module.css";

export type SessionViewProps = {
  state: StudyState;
  act: (action: StudyAction) => Promise<boolean>;
  now: number;
  onManageSubjects?: () => void;
};

export function duration(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600),
    minutes = Math.floor((total % 3600) / 60);
  if (hours) return hours + "시간" + (minutes ? " " + minutes + "분" : "");
  if (minutes) return minutes + "분";
  return total + "초";
}

export function digits(seconds: number) {
  const n = Math.floor(Math.max(0, seconds));
  return [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60]
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
}

const KOREA_OFFSET = 9 * 3600_000;
export function seoulInput(time: number | string) {
  const millis = typeof time === "number" ? time : Date.parse(time);
  return new Date(millis + KOREA_OFFSET).toISOString().slice(0, 19);
}
export function readSeoul(value: string) {
  if (!value) return null;
  const ms = Date.parse(value + "+09:00");
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}
export function dayLabel(day: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Seoul",
  }).format(new Date(day + "T12:00:00+09:00"));
}
export function dayStart(day: string) {
  return Date.parse(day + "T05:00:00+09:00");
}
export function clockLabel(iso: string) {
  return seoulInput(iso).slice(11, 16);
}

export function Dialog({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const label = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => {
      el?.close();
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      aria-labelledby={label}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id={label}>{title}</h2>
        <button
          type="button"
          disabled={busy}
          className={styles.iconButton}
          onClick={onClose}
          aria-label="닫기"
        >
          ×
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function Dot({ color }: { color: string }) {
  return (
    <span
      className={styles.dot}
      style={{ background: color }}
      aria-hidden="true"
    />
  );
}
