"use client";

import { useState } from "react";
import { schedulePlan } from "@/lib/plans";
import {
  BookOpen,
  Check,
  Flag,
  FolderOpen,
  Palmtree,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import {
  GOAL_START,
  type Rest,
  type StudyAction,
  type StudyState,
  type Subject,
} from "@/lib/study";

type Props = {
  state: StudyState;
  act: (action: StudyAction) => Promise<boolean>;
  today: string;
};
const colors = [
  "#d6f489",
  "#91d5c7",
  "#b6a9ea",
  "#f2a68f",
  "#f2cc7c",
  "#89b8e5",
];
function Buttons({
  name,
  edit,
  remove,
}: {
  name: string;
  edit: () => void;
  remove: () => void;
}) {
  return (
    <span className="edit-actions">
      <button
        type="button"
        className="icon-btn"
        aria-label={name + " 수정"}
        onClick={edit}
      >
        <Pencil size={15} />
      </button>
      <button
        type="button"
        className="icon-btn"
        aria-label={name + " 삭제"}
        onClick={remove}
      >
        <Trash2 size={15} />
      </button>
    </span>
  );
}
function Subjects({ state, act }: Pick<Props, "state" | "act">) {
  const [catId, setCatId] = useState(""),
    [catName, setCatName] = useState("");
  const [editing, setEditing] = useState<Subject | null>(null);
  const [name, setName] = useState(""),
    [categoryId, setCategoryId] = useState(state.categories[0]?.id || ""),
    [color, setColor] = useState(colors[0]);
  const selected = state.categories.some((c) => c.id === categoryId)
    ? categoryId
    : state.categories[0]?.id || "";
  function clean() {
    setName("");
    setEditing(null);
    setColor(
      colors[(state.subjects.length + (editing ? 0 : 1)) % colors.length],
    );
  }
  const [showCategories, setShowCategories] = useState(
    state.categories.length === 0,
  );
  return (
    <section className="panel">
      <div className="panel-top">
        <h2>
          <BookOpen size={19} />
          공부 과목
        </h2>
        <button
          type="button"
          className="text-btn"
          aria-expanded={showCategories}
          onClick={() => setShowCategories(!showCategories)}
        >
          <FolderOpen size={16} />
          카테고리 관리
        </button>
      </div>
      {showCategories && (
        <div className="category-editor">
          <h3>카테고리</h3>
          {state.categories.map((c) => (
            <div className="setting-row" key={c.id}>
              {c.name}
              <Buttons
                name={c.name}
                edit={() => {
                  setCatId(c.id);
                  setCatName(c.name);
                }}
                remove={() => {
                  if (window.confirm(c.name + " 카테고리를 삭제할까?"))
                    void act({ type: "category.delete", id: c.id });
                }}
              />
            </div>
          ))}
          <form
            className="inline-form"
            onSubmit={async (e) => {
              e.preventDefault();
              const id = catId || crypto.randomUUID();
              if (await act({ type: "category.save", id, name: catName })) {
                setCatId("");
                setCatName("");
                setCategoryId(id);
              }
            }}
          >
            <label>
              카테고리 이름
              <input
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="예: 3단계"
              />
            </label>
            <button className="subtle-btn">
              {catId ? "이름 저장" : "카테고리 추가"}
            </button>
            {catId && (
              <button
                type="button"
                className="icon-btn"
                aria-label="카테고리 수정 취소"
                onClick={() => {
                  setCatId("");
                  setCatName("");
                }}
              >
                <X size={16} />
              </button>
            )}
          </form>
        </div>
      )}
      {state.subjects.length > 0 && (
        <div className="subject-groups">
          {state.categories.map((c) => {
            const group = state.subjects.filter((s) => s.categoryId === c.id);
            return (
              !!group.length && (
                <div key={c.id}>
                  <h3>{c.name}</h3>
                  {group.map((s) => (
                    <div className="setting-row" key={s.id}>
                      <span className="swatch-label">
                        <i style={{ background: s.color }} />
                        {s.name}
                      </span>
                      <Buttons
                        name={s.name}
                        edit={() => {
                          setEditing(s);
                          setName(s.name);
                          setCategoryId(s.categoryId);
                          setColor(s.color);
                        }}
                        remove={() => {
                          if (window.confirm(s.name + " 과목을 삭제할까?"))
                            void act({ type: "subject.delete", id: s.id });
                        }}
                      />
                    </div>
                  ))}
                </div>
              )
            );
          })}
        </div>
      )}
      {!!state.categories.length && (
        <form
          className="subject-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (
              await act({
                type: "subject.save",
                id: editing?.id || crypto.randomUUID(),
                name,
                categoryId: selected,
                color,
              })
            )
              clean();
          }}
        >
          <div className="form-line">
            <label>
              과목 이름
              <input
                required
                placeholder="예: 회계학"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              카테고리
              <select
                value={selected}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {state.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="form-footer">
            <div className="color-row" role="group" aria-label="과목 색상">
              {colors.map((c, i) => (
                <button
                  type="button"
                  aria-label={
                    ["라임", "민트", "라벤더", "코랄", "노랑", "파랑"][i]
                  }
                  aria-pressed={color === c}
                  key={c}
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                >
                  {color === c && <Check size={15} />}
                </button>
              ))}
            </div>
            <div className="button-row">
              {editing && (
                <button type="button" className="text-btn" onClick={clean}>
                  취소
                </button>
              )}
              <button className="primary">
                <Plus size={15} />
                {editing ? "과목 저장" : "과목 추가"}
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  );
}
function Goals({ state, act, today }: Props) {
  const earliest = today > GOAL_START ? today : GOAL_START;
  const [day, setDay] = useState(earliest);
  const scheduled = [...state.goals]
    .sort((a, b) => b.day.localeCompare(a.day))
    .find((g) => g.day <= day);
  const [minutes, setMinutes] = useState(String(scheduled?.minutes || 120));
  return (
    <section className="panel">
      <div className="panel-top">
        <h2>
          <Flag size={19} />
          일일 목표
        </h2>
      </div>
      <div className="goal-history">
        {state.goals.map((g) => (
          <div className="setting-row" key={g.day}>
            <span>{g.day}부터</span>
            <strong>{g.minutes}분</strong>
          </div>
        ))}
      </div>
      <form
        className="form-line"
        onSubmit={async (e) => {
          e.preventDefault();
          await act({ type: "goal.set", day, minutes: Number(minutes) });
        }}
      >
        <label>
          적용 시작 학습일
          <input
            type="date"
            min={earliest}
            required
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
        <label>
          목표시간 (분)
          <input
            type="number"
            min="1"
            max="1440"
            required
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
          />
        </label>
        <button className="subtle-btn">목표 저장</button>
      </form>
    </section>
  );
}
function Rests({ state, act, today }: Props) {
  const fresh = (): Rest => ({
    id: "",
    startDay: today,
    endDay: today,
    reason: "",
  });
  const [draft, setDraft] = useState<Rest>(fresh);
  const [scheduleError, setScheduleError] = useState("");
  function scheduleChange(nextRests: Rest[]) {
    const next = { ...state, rests: nextRests };
    const lines: string[] = [];
    for (const plan of state.plans) {
      const name = state.subjects.find(s => s.id === plan.subjectId)?.name;
      const oldDates = new Map(schedulePlan(state, plan.subjectId).map(day => [day.id, day.date]));
      for (const day of schedulePlan(next, plan.subjectId)) {
        const previous = oldDates.get(day.id);
        if (previous && previous !== day.date) lines.push(`${name} ${day.number}일차 · ${previous} → ${day.date}`);
      }
    }
    if (!lines.length) return "";
    const remaining = lines.length > 5 ? `\n외 ${lines.length - 5}개 일차` : "";
    return `공부 계획 ${lines.length}개 일차의 예정일이 바뀌어.\n${lines.slice(0, 5).join("\n")}${remaining}`;
  }
  return (
    <section className="panel">
      <div className="panel-top">
        <h2>
          <Palmtree size={19} />
          휴식 기간
        </h2>
      </div>
      <div>
        {[...state.rests]
          .sort((a, b) => b.startDay.localeCompare(a.startDay))
          .map((r) => (
            <div className="setting-row" key={r.id}>
              <span className="rest-summary">
                <strong>{r.reason}</strong>
                <small>
                  {r.startDay}
                  {r.endDay !== r.startDay ? " ~ " + r.endDay : ""}
                </small>
              </span>
              <Buttons
                name={r.reason}
                edit={() => setDraft(r)}
                remove={() => {
                  const changes = scheduleChange(state.rests.filter(rest => rest.id !== r.id));
                  if (
                    window.confirm(
                      r.reason +
                        " 휴식을 삭제할까? 해당 날짜에 원래 목표가 적용돼." + (changes ? "\n\n" + changes : ""),
                    )
                  )
                    void act({ type: "rest.delete", id: r.id });
                }}
              />
            </div>
          ))}
      </div>
      <form
        className="rest-form"
        onSubmit={async (e) => {
          e.preventDefault();
          const rest = { ...draft, id: draft.id || crypto.randomUUID() };
          let changes: string;
          try {
            changes = scheduleChange([...state.rests.filter(r => r.id !== rest.id), rest]);
            setScheduleError("");
          } catch (error) {
            setScheduleError(error instanceof Error ? error.message : "휴식 기간과 계획 종료일을 확인해 줘.");
            return;
          }
          if (changes && !window.confirm(changes + "\n\n이 일정으로 저장할까?")) return;
          if (
            await act({
              type: "rest.save",
              rest,
            })
          )
            setDraft(fresh());
        }}
      >
        <div className="form-line">
          <label>
            시작 학습일
            <input
              type="date"
              required
              value={draft.startDay}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  startDay: e.target.value,
                  endDay:
                    draft.endDay < e.target.value
                      ? e.target.value
                      : draft.endDay,
                })
              }
            />
          </label>
          <label>
            종료 학습일
            <input
              type="date"
              required
              min={draft.startDay}
              value={draft.endDay}
              onChange={(e) => setDraft({ ...draft, endDay: e.target.value })}
            />
          </label>
        </div>
        {scheduleError && <p role="alert">{scheduleError}</p>}
        <div className="inline-form">
          <label>
            휴식 사유
            <input
              required
              placeholder="예: 여행"
              value={draft.reason}
              onChange={(e) => setDraft({ ...draft, reason: e.target.value })}
            />
          </label>
          <button className="subtle-btn">
            {draft.id ? "휴식 저장" : "휴식 추가"}
          </button>
          {draft.id && (
            <button
              className="text-btn"
              type="button"
              onClick={() => setDraft(fresh())}
            >
              취소
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
export default function Settings(props: Props) {
  return (
    <div className="settings-stack">
      <Subjects {...props} />
      <Goals {...props} />
      <Rests {...props} />
    </div>
  );
}
