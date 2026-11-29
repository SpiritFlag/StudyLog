"use client";

import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  CalendarRange,
  ChartColumnIncreasing,
  Flag,
  Layers3,
  TrendingUp,
} from "lucide-react";
import { DEFAULT_GROUP_ID, type StudyActivity, type StudyState } from "@/lib/study";
import {
  cumulative,
  activityLabels,
  inStudyGroup,
  leadingSubject,
  periodBounds,
  shiftDay,
  studyDay,
  summary,
  type DayStats,
} from "@/lib/analytics";
import styles from "./analysis.module.css";

type Mode = "day" | "week" | "month";
type Sample = {
  label: string;
  date: string;
  seconds: number;
  subjectSeconds: Record<string, number>;
  subjectActivities?: DayStats["subjectActivities"];
};
const modeNames = { day: "일", week: "주", month: "월" };
const fmt = (seconds: number) => {
  const m = Math.floor(Math.abs(seconds) / 60);
  if (!m && seconds) return "1분 미만";
  return m >= 60
    ? Math.floor(m / 60) + "시간" + (m % 60 ? " " + (m % 60) + "분" : "")
    : m + "분";
};
const shortDate = (day: string) => day.slice(5).replace("-", ".");
const weekLabels = ["일", "월", "화", "수", "목", "금", "토"];
const weekday = (day: string) => new Date(day + "T12:00:00Z").getUTCDay();
const dateMin = (a: string, b: string) => (a < b ? a : b);
const activities: StudyActivity[] = ["lecture", "review", "unspecified"];
function activityColor(color: string, activity: StudyActivity) {
  if (activity === "review") return `color-mix(in srgb, ${color} 48%, #fff)`;
  if (activity === "unspecified") return `repeating-linear-gradient(135deg, ${color} 0 3px, #263637 3px 4px)`;
  return color;
}
function Bars({ samples, state }: { samples: Sample[]; state: StudyState }) {
  const max = Math.max(
    3600,
    Math.ceil(Math.max(...samples.map((s) => s.seconds)) / 3600) * 3600,
  );
  return (
    <div className="bars-wrap">
      <div className="bars-axis">
        <span>{max / 3600}h</span>
        <span>{max / 7200}h</span>
        <span>0</span>
      </div>
      <div className="bars">
        {samples.map((s, i) => {
          const segments = s.subjectActivities
            ? activities.flatMap((activity) => state.subjects.map((sub) => ({
                key: sub.id + "/" + activity,
                label: sub.name + " " + activityLabels[activity],
                color: activityColor(sub.color, activity),
                seconds: s.subjectActivities?.[sub.id]?.[activity] ?? 0,
              })))
            : state.subjects.map((sub) => ({ key: sub.id, label: sub.name, color: sub.color, seconds: s.subjectSeconds[sub.id] ?? 0 }));
          const visible = segments.filter((segment) => segment.seconds > 0);
          const label = [s.date, "총 " + fmt(s.seconds), ...visible.map((v) => v.label + " " + fmt(v.seconds))].join(" · ");
          return (
            <div
              className="bar-col"
              key={s.date}
              title={label}
              aria-label={label}
              role="img"
            >
              <div className="bar-slot">
                <div
                  className="bar-stack"
                  style={{ height: Math.min(100, (s.seconds / max) * 100) + "%" }}
                >
                  {visible.map((segment) => (
                    <div key={segment.key} style={{ height: (segment.seconds / s.seconds) * 100 + "%", background: segment.color }} />
                  ))}
                </div>
              </div>
              <span className={i === samples.length - 1 ? "last" : ""}>
                {s.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
function Legend({
  state,
  values,
}: {
  state: StudyState;
  values: Record<string, number>;
}) {
  return (
    <div className="legend">
      {state.subjects
        .filter((s) => values[s.id] > 0)
        .map((s) => (
          <span key={s.id}>
            <i style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
    </div>
  );
}
export function WeekCard({
  state,
  now,
  onMore,
}: {
  state: StudyState;
  now: number;
  onMore: () => void;
}) {
  const end = studyDay(now);
  const week = summary(state, shiftDay(end, -6), end, now);
  return (
    <section className="panel week-card">
      <div className="panel-top">
        <h2>
          <ChartColumnIncreasing size={19} />
          최근 7일
        </h2>
        <button className="text-btn" onClick={onMore}>
          분석 보기 <ArrowUpRight size={15} />
        </button>
      </div>
      <div className="chart-total">
        {fmt(week.seconds)}
        <small>총 공부시간</small>
      </div>
      <Bars
        samples={week.days.map((d) => ({
          ...d,
          date: d.day,
          label: d.day === end ? "오늘" : weekLabels[weekday(d.day)],
        }))}
        state={state}
      />
      <Legend state={state} values={week.subjectSeconds} />
      <div className="legend" aria-label="공부 유형">
        {activities.filter((activity) => activity !== "unspecified" || week.days.some((d) =>
          Object.values(d.subjectActivities).some((value) => value.unspecified > 0))).map((activity) => (
          <span key={activity}><i style={{ background: activityColor("#7f9b97", activity) }} />{activityLabels[activity]}</span>
        ))}
      </div>
    </section>
  );
}
function CumulativeChart({
  state,
  now,
  end,
}: {
  state: StudyState;
  now: number;
  end: string;
}) {
  const points = cumulative(state, end, now);
  const last = points.at(-1);
  const max = Math.max(
    3600,
    ...points.map((p) => Math.max(p.actualSeconds, p.goalSeconds)),
  );
  // Include a zero point immediately before the first counted study day.
  const plot = [{ actualSeconds: 0, goalSeconds: 0 }, ...points];
  const line = (field: "actualSeconds" | "goalSeconds") =>
    plot
      .map(
        (p, i) =>
          (4 + (592 * i) / Math.max(1, plot.length - 1)).toFixed(1) +
          "," +
          (112 - (104 * p[field]) / max).toFixed(1),
      )
      .join(" ");
  const diff = (last?.actualSeconds || 0) - (last?.goalSeconds || 0);
  return (
    <section className="panel">
      <div className="panel-top">
        <h2>
          <Flag size={19} />
          누적 목표와 실제
        </h2>
      </div>
      <div className="metric-pair">
        <strong>{fmt(last?.actualSeconds || 0)}</strong>
        <span>
          {diff === 0
            ? "목표와 같음"
            : fmt(diff) + (diff > 0 ? " 초과" : " 부족")}
        </span>
      </div>
      <svg
        className="line-chart"
        viewBox="0 0 600 120"
        preserveAspectRatio="none"
        role="img"
        aria-label={
          "누적 공부 " +
          fmt(last?.actualSeconds || 0) +
          ", 누적 목표 " +
          fmt(last?.goalSeconds || 0)
        }
      >
        {[12, 62, 112].map((y) => (
          <line
            key={y}
            x1="0"
            x2="600"
            y1={y}
            y2={y}
            stroke="var(--line)"
            strokeDasharray="3 4"
          />
        ))}
        <polyline
          fill="none"
          stroke="#aba4da"
          strokeWidth="2"
          strokeDasharray="6 5"
          points={line("goalSeconds")}
          vectorEffect="non-scaling-stroke"
        />
        <polyline
          fill="none"
          stroke="var(--lime)"
          strokeWidth="3"
          points={line("actualSeconds")}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="chart-labels">
        <span>{points[0]?.day || "목표 시작 전"}</span>
        <span>{end}</span>
      </div>
      <div className="legend">
        <span>
          <i style={{ background: "var(--lime)" }} />
          실제 공부
        </span>
        <span>
          <i style={{ background: "#aba4da" }} />
          목표 {fmt(last?.goalSeconds || 0)}
        </span>
      </div>
    </section>
  );
}
export function Heatmap({
  state,
  now,
  end,
  onDay,
  selectedDay,
}: {
  state: StudyState;
  now: number;
  end: string;
  onDay: (day: string) => void;
  selectedDay?: string;
}) {
  const monday = periodBounds(end, "week").startDay;
  const start = shiftDay(monday, -7 * 12);
  const heat = summary(state, start, end, now);
  return (
    <section className="panel heat-panel">
      <div className="panel-top">
        <h2>
          <CalendarRange size={19} />
          공부 히트맵
        </h2>
        <span className="muted">최근 13주</span>
      </div>
      <div className="heat-layout">
        <div className="weekday-label">
          {["월", "", "수", "", "금", "", "일"].map((label, i) => (
            <span key={i}>{label}</span>
          ))}
        </div>
        <div className="heat-grid">
          {heat.days.map((d) => {
            const level =
              d.seconds === 0
                ? 0
                : d.seconds < 1800
                  ? 1
                  : d.seconds < 3600
                    ? 2
                    : d.seconds < 7200
                      ? 3
                      : 4;
            const lead = leadingSubject(state, d);
            const label = [d.day, fmt(d.seconds), d.rest && "휴식", lead?.name].filter(Boolean).join(" · ");
            return (
              <button
                key={d.day}
                aria-label={label}
                aria-pressed={selectedDay === undefined ? undefined : selectedDay === d.day}
                title={label}
                className={"heat level" + level + (d.rest ? " rest" : "") + " " + styles.heatDay}
                style={lead ? { backgroundColor: `color-mix(in srgb, ${lead.color} ${[0, 30, 52, 75, 100][level]}%, #263637)` } : undefined}
                onClick={() => onDay(d.day)}
              />
            );
          })}
        </div>
      </div>
      <Legend state={state} values={heat.subjectSeconds} />
      <div className="heat-legend">
        <span>적게</span>
        {[0, 1, 2, 3, 4].map((i) => (
          <i className={"heat level" + i} key={i} />
        ))}
        <span>많이</span>
        <i className="heat level0 rest" />
        <span>휴식</span>
      </div>
    </section>
  );
}
function Breakdown({
  state,
  now,
  end,
}: {
  state: StudyState;
  now: number;
  end: string;
}) {
  const [category, setCategory] = useState("");
  const firstDay = state.sessions.reduce(
    (earliest, s) =>
      dateMin(earliest, s.day || (s.startedAt ? studyDay(s.startedAt) : end)),
    end,
  );
  const all = summary(state, firstDay, end, now);
  const subjects = state.subjects
    .filter((s) => !category || s.categoryId === category)
    .sort(
      (a, b) =>
        (all.subjectSeconds[b.id] || 0) - (all.subjectSeconds[a.id] || 0),
    );
  const total = category ? all.categorySeconds[category] || 0 : all.seconds;
  return (
    <section className="panel">
      <div className="panel-top">
        <h2>
          <Layers3 size={19} />
          과목별 누적
        </h2>
        <select
          aria-label="누적 분석 카테고리"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">전체 카테고리</option>
          {state.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </div>
      <div className="chart-total">
        {fmt(total)}
        <small>{shortDate(end)}까지</small>
      </div>
      <div className="breakdown">
        {subjects.map((s) => (
          <div key={s.id}>
            <div className="subject-line">
              <span>
                <i style={{ background: s.color }} />
                {s.name}
              </span>
              <span>
                {fmt(all.subjectSeconds[s.id] || 0)}{" "}
                <b>
                  {total
                    ? Math.round(
                        ((all.subjectSeconds[s.id] || 0) / total) * 100,
                      )
                    : 0}
                  %
                </b>
              </span>
            </div>
            <div className="meter">
              <i
                style={{
                  width:
                    (total
                      ? ((all.subjectSeconds[s.id] || 0) / total) * 100
                      : 0) + "%",
                  background: s.color,
                }}
              />
            </div>
          </div>
        ))}
      </div>
      {!subjects.length && (
        <p className="empty-note">등록한 과목이 여기에 표시돼.</p>
      )}
      {!category && state.categories.length > 0 && (
        <div className="category-totals">
          {state.categories.map((c) => (
            <span key={c.id}>
              {c.name} <b>{fmt(all.categorySeconds[c.id] || 0)}</b>
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
export function Analytics({
  state: account,
  now,
  onDay,
}: {
  state: StudyState;
  now: number;
  onDay: (d: string) => void;
}) {
  const [group, setGroup] = useState(DEFAULT_GROUP_ID);
  const groups = account.groups;
  const selectedGroup = groups.find((g) => g.id === group) ?? groups[0];
  const groupId = selectedGroup?.id ?? DEFAULT_GROUP_ID;
  const state = useMemo(() => inStudyGroup(account, groupId), [account, groupId]);
  const [mode, setMode] = useState<Mode>("day");
  const [selected, setSelected] = useState("");
  const today = studyDay(now),
    end = selected || today;
  const n = mode === "month" ? 6 : 7;
  const bounds = periodBounds(end, mode);
  const current = summary(state, bounds.startDay, end, now);
  const previousBounds = periodBounds(end, mode, -1);
  const previous = summary(
    state,
    previousBounds.startDay,
    previousBounds.endDay,
    now,
  );
  const samples = Array.from({ length: n }, (_, i) => {
    const b = periodBounds(end, mode, i + 1 - n);
    const agg = summary(state, b.startDay, dateMin(b.endDay, end), now);
    return {
      date: b.startDay,
      label:
        mode === "month"
          ? Number(b.startDay.slice(5, 7)) + "월"
          : shortDate(b.startDay),
      seconds: agg.seconds,
      subjectSeconds: agg.subjectSeconds,
    };
  });
  const delta = current.seconds - previous.seconds;
  const prefix = modeNames[mode];
  const previousLabel = { day: "전날", week: "이전 주", month: "이전 달" }[mode];
  return (
    <div className="stats-grid">
      <div className={"wide " + styles.groupHeading}>
        <h2>{selectedGroup?.name ?? "독학사"} 누적 분석</h2>
        {groups.length > 1 && (
          <select aria-label="분석 대분류" value={groupId} onChange={(e) => setGroup(e.target.value)}>
            {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          </select>
        )}
      </div>
      <Breakdown key={groupId} state={state} now={now} end={end} />
      <Heatmap state={state} now={now} end={end} onDay={onDay} />
      <div className="analysis-controls">
        <div className="segment">
          {(["day", "week", "month"] as const).map((m) => (
            <button
              key={m}
              aria-pressed={mode === m}
              onClick={() => setMode(m)}
            >
              {modeNames[m]}별
            </button>
          ))}
        </div>
        <label>
          기준 학습일{" "}
          <input
            aria-label="분석 기준 학습일"
            type="date"
            value={end}
            max={today}
            onChange={(e) =>
              setSelected(e.target.value > today ? today : e.target.value)
            }
          />
        </label>
      </div>
      <section className="panel wide">
        <div className="panel-top">
          <h2>
            <TrendingUp size={19} />
            {prefix}별 공부시간
          </h2>
          <span className="muted">
            {shortDate(samples[0].date)} – {shortDate(end)}
          </span>
        </div>
        <div className="metric-pair">
          <strong>{fmt(current.seconds)}</strong>
          <span>
            {previousLabel} 전체 {fmt(previous.seconds)} ·{" "}
            {delta === 0
              ? "같음"
              : fmt(delta) + (delta > 0 ? " 증가" : " 감소")}
          </span>
        </div>
        <Bars samples={samples} state={state} />
        <Legend state={state} values={current.subjectSeconds} />
      </section>
      {groups.length <= 1 && (
        <div className="wide"><CumulativeChart state={state} now={now} end={end} /></div>
      )}
    </div>
  );
}
