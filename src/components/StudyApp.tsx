"use client";

import { SignInButton, UserButton, useAuth } from "@clerk/nextjs";
import {
  Activity,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  ChevronRight,
  Clock3,
  History,
  LoaderCircle,
  ListChecks,
  Menu,
  Plus,
  Settings2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StudyState, StudyAction } from "@/lib/study";
import { studyDay } from "@/lib/analytics";
import { TimerView, HistoryView } from "./session";
import { Analytics, WeekCard } from "./Stats";
import Settings from "./Settings";
import StudyGoals from "./StudyGoals";

const pages = [
  { id: "today", title: "오늘의 공부", icon: Activity },
  { id: "stats", title: "학습 분석", icon: ChartNoAxesCombined },
  { id: "history", title: "공부 기록", icon: History },
  { id: "goals", title: "공부 목표", icon: ListChecks },
  { id: "settings", title: "과목과 설정", icon: Settings2 },
] as const;
type Page = (typeof pages)[number]["id"];
type Snapshot = { state: StudyState; version: number };
function pageFromHash(): Page {
  return pages.find((p) => "#" + p.id === window.location.hash)?.id ?? "today";
}
function Brand() {
  return (
    <span className="brand">
      <span className="brand-icon">
        <BookOpen size={21} strokeWidth={2.4} />
      </span>
      Study<span className="brand-light">Log</span>
    </span>
  );
}
function AuthenticatedApp() {
  const { isLoaded, userId } = useAuth();
  if (!isLoaded)
    return (
      <main className="gate">
        <LoaderCircle className="spin" />
        로그인 확인 중…
      </main>
    );
  if (!userId)
    return (
      <main className="gate">
        <Brand />
        <h1>나의 공부 기록</h1>
        <SignInButton mode="modal">
          <button className="primary">로그인</button>
        </SignInButton>
      </main>
    );
  return <Workspace key={userId} account />;
}
export default function StudyApp({ clerkEnabled }: { clerkEnabled: boolean }) {
  return clerkEnabled ? <AuthenticatedApp /> : <Workspace account={false} />;
}
function Workspace({ account }: { account: boolean }) {
  const [page, setPage] = useState<Page>("today");
  const [drawer, setDrawer] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [now, setNow] = useState(Date.now);
  const [actionError, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const error = actionError || loadError;
  function clearErrors() { setError(""); setLoadError(""); }
  const [manualKey, setManualKey] = useState(0);
  const [historyDay, setHistoryDay] = useState<string>();
  const [settingsKey, setSettingsKey] = useState(0);
  const revision = useRef(-1);
  const writing = useRef(false);
  const alive = useRef(true);
  const install = useCallback((next: Snapshot) => {
    if (
      !alive.current ||
      !next.state ||
      !Number.isInteger(next.version) ||
      next.version <= revision.current
    )
      return;
    revision.current = next.version;
    setSnapshot(next);
  }, []);
  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/study", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "기록을 불러올 수 없어.");
      install(result);
      if (alive.current) setLoadError("");
    } catch (e) {
      if (alive.current)
        setLoadError(e instanceof Error ? e.message : "서버에 연결할 수 없어.");
    }
  }, [install]);
  useEffect(() => {
    alive.current = true;
    void refresh();
    const foreground = () => {
      if (!document.hidden) {
        setNow(Date.now());
        void refresh();
      }
    };
    const timer = window.setInterval(foreground, 8000);
    window.addEventListener("focus", foreground);
    document.addEventListener("visibilitychange", foreground);
    return () => {
      alive.current = false;
      clearInterval(timer);
      window.removeEventListener("focus", foreground);
      document.removeEventListener("visibilitychange", foreground);
    };
  }, [refresh]);
  const active =
    snapshot?.state.sessions.some((s) => s.startedAt && !s.endedAt) ?? false;
  useEffect(() => {
    const timer = setInterval(
      () => {
        if (!document.hidden) setNow(Date.now());
      },
      active ? 1000 : 15000,
    );
    return () => clearInterval(timer);
  }, [active]);
  useEffect(() => {
    const sync = () => {
      setPage(pageFromHash());
      setDrawer(false);
    };
    sync();
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const act = useCallback(
    async (action: StudyAction) => {
      if (writing.current || revision.current < 0) return false;
      writing.current = true;
      setError("");
      try {
        const response = await fetch("/api/study", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ version: revision.current, action }),
        });
        const result = await response.json();
        if (result.state) install(result);
        if (!response.ok) throw new Error(result.error || "저장하지 못했어.");
        setNow(Date.now());
        return true;
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "저장 결과를 확인할 수 없어.",
        );
        void refresh();
        return false;
      } finally {
        writing.current = false;
      }
    },
    [install, refresh],
  );
  const go = (next: Page) => {
    setDrawer(false);
    setPage(next);
    window.location.hash = next;
    window.scrollTo({ top: 0 });
  };
  const manage = () => {
    setSettingsKey((k) => k + 1);
    go("settings");
  };
  const today = studyDay(now);
  const title = pages.find((p) => p.id === page)!.title;
  const dateLabel = new Intl.DateTimeFormat("ko-KR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "long",
    timeZone: "Asia/Seoul",
  }).format(new Date(today + "T12:00:00+09:00"));
  return (
    <div className="workspace">
      {drawer && (
        <button
          className="scrim"
          aria-label="메뉴 닫기"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside
        className={"rail " + (drawer ? "is-open" : "")}
        aria-label="주 메뉴"
      >
        <a
          href="#today"
          aria-label="StudyLog 오늘의 공부"
          className="brand-link"
          onClick={() => go("today")}
        >
          <Brand />
        </a>
        <nav>
          {pages.map(({ id, title, icon: Icon }) => (
            <a
              key={id}
              href={"#" + id}
              aria-current={page === id ? "page" : undefined}
              className={"nav-link " + (page === id ? "current" : "")}
              onClick={() => go(id)}
            >
              <Icon size={19} />
              {title}
              {page === id && (
                <ChevronRight className="nav-chevron" size={15} />
              )}
            </a>
          ))}
        </nav>
        <div className="rail-foot">
          {account && <UserButton />}
          <div className="day-boundary">
            <Clock3 size={15} />
            <span>
              학습일 기준 <b>05:00 KST</b>
            </span>
          </div>
        </div>
      </aside>
      <main className="content">
        <div className="mobilebar">
          <Brand />
          <button
            className="icon-btn"
            aria-label="메뉴 열기"
            onClick={() => setDrawer((v) => !v)}
          >
            <Menu />
          </button>
        </div>
        <header className="page-head">
          <div>
            <div className="date-line" suppressHydrationWarning>
              <CalendarDays size={14} />
              {dateLabel}
            </div>
            <h1>{title}</h1>
          </div>
          {page === "today" && snapshot && (
            <button
              className="subtle-btn"
              onClick={() => setManualKey((k) => k + 1)}
            >
              <Plus size={16} />
              기록 추가
            </button>
          )}
        </header>
        {error && (
          <div className="error-toast" role="alert">
            <span>{error}</span>
            <button aria-label="알림 닫기" onClick={clearErrors}>
              <X size={16} />
            </button>
          </div>
        )}
        {!snapshot ? (
          <section className="loading-panel">
            {error ? (
              <button
                className="subtle-btn"
                onClick={() => {
                  clearErrors();
                  void refresh();
                }}
              >
                다시 불러오기
              </button>
            ) : (
              <>
                <LoaderCircle className="spin" size={18} />
                기록을 불러오는 중…
              </>
            )}
          </section>
        ) : page === "settings" ? (
          <Settings
            key={settingsKey}
            state={snapshot.state}
            act={act}
            today={today}
          />
        ) : page === "goals" ? (
          <StudyGoals state={snapshot.state} act={act} now={now} onManageSubjects={manage} />
        ) : page === "stats" ? (
          <Analytics
            state={snapshot.state}
            now={now}
            onDay={(day) => {
              setHistoryDay(day);
              go("history");
            }}
          />
        ) : page === "history" ? (
          <HistoryView
            key={historyDay || "all"}
            initialDay={historyDay}
            state={snapshot.state}
            act={act}
            now={now}
            onManageSubjects={manage}
          />
        ) : (
          <div className="today-grid">
            <TimerView
              state={snapshot.state}
              act={act}
              now={now}
              onManageSubjects={manage}
            />
            <WeekCard
              state={snapshot.state}
              now={now}
              onMore={() => go("stats")}
            />
            <HistoryView
              compact
              openCreateKey={manualKey}
              state={snapshot.state}
              act={act}
              now={now}
              onManageSubjects={manage}
            />
          </div>
        )}
      </main>
    </div>
  );
}
