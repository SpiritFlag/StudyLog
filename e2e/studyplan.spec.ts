import { expect, test, type Page } from "@playwright/test";
import { shiftDay, studyDay } from "../src/lib/dates";
import type { StudyAction, StudyState } from "../src/lib/study";

async function seed(page: Page, action: StudyAction) {
  const current = await (await page.request.get("/api/study")).json();
  const response = await page.request.post("/api/study", { data: { version: current.version, action } });
  expect(response.ok()).toBe(true);
}

test("전체 계획 달력, 차시 편집과 기록 연결, 실제 일차 탭과 휴식 일정", async ({ page }) => {
  const today = studyDay();
  const tomorrow = shiftDay(today, 1);
  const later = shiftDay(today, 2);
  const subjectId = "plan-test-subject";
  const subject = "목표 검증 과목";
  const otherSubject = "겹치는 계획 과목";
  const state = async (): Promise<StudyState> => (await (await page.request.get("/api/study")).json()).state;
  async function openDay(date: string) {
    const cell = page.getByRole("button", { name: new RegExp("^" + date + ".*" + subject) });
    if (!await cell.count()) await page.getByRole("button", { name: "다음 달", exact: true }).click();
    await cell.click();
  }
  await seed(page, { type: "subject.save", id: subjectId, categoryId: "stage-2", color: "#91d5c7", name: subject });
  for (const [id, day, mode, minutes] of [
    ["lecture", shiftDay(today, -2), "main", 37],
    ["review", today, "main", 12],
    ["extra", today, "side", 15],
  ] as const) {
    await seed(page, { type: "session.save", session: {
      id: "plan-test-" + id, subjectId, day, mode, minutes, activity: id === "lecture" ? "lecture" : "review",
      startedAt: null, endedAt: null, memo: "테스트 " + id,
    } });
  }

  await page.goto("/#goals");
  await expect(page.getByRole("button", { name: "다음 달", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "계획 만들기" }).click();
  const chooseSubject = page.getByRole("button", { name: subject, exact: true });
  if (await chooseSubject.count()) await chooseSubject.click();
  await expect(page.getByLabel("계획 기간 (일)")).toHaveValue("14");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await expect(page.getByRole("region", { name: subject + " 1일차", exact: true })).toBeVisible();
  await seed(page, { type: "subject.save", id: "parallel-plan-subject", categoryId: "stage-2", color: "#b6a9ea", name: otherSubject });
  await seed(page, { type: "plan.save", plan: { subjectId: "parallel-plan-subject", startDay: today, days: [{ id: "parallel-blank-day", lessons: [] }] } });
  await page.reload();
  await expect(page.getByRole("region", { name: subject + " 1일차", exact: true })).toBeVisible();
  await expect(page.getByRole("region", { name: otherSubject + " 1일차", exact: true })).toBeVisible();
  await expect(page.getByText("차시 미배정 기록", { exact: true })).toHaveCount(0);
  const savedDays = (await state()).plans.find(p => p.subjectId === subjectId)!.days;
  expect(savedDays).toHaveLength(14);
  expect(savedDays.every(d => d.lessons.length === 0)).toBe(true);

  await openDay(tomorrow);
  await page.getByRole("button", { name: "차시 편집", exact: true }).click();
  const dayTwo = page.getByRole("group", { name: "계획 2일차", exact: true });
  await expect(page.locator("fieldset")).toHaveCount(1);
  await dayTwo.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 2일차 1차시 이름").fill("3장 자산");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "3장 자산" })).toBeVisible();

  await page.getByRole("button", { name: "계획 편집" }).click();
  await page.getByRole("button", { name: subject, exact: true }).click();
  const dayOne = page.getByRole("group", { name: "계획 1일차", exact: true });
  await dayOne.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 1일차 1차시 이름").fill("1장 거래");
  await dayOne.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 1일차 2차시 이름").fill("2장 자본");
  await page.getByLabel("계획 기간 (일)").fill("15");
  await page.getByLabel("계획 기간 (일)").press("Tab");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await expect(page.getByRole("button", { name: "계획 저장" })).toHaveCount(0);
  const updatedDays = (await state()).plans.find(p => p.subjectId === subjectId)!.days;
  expect(updatedDays).toHaveLength(15);
  expect(updatedDays.slice(0, 14).map(d => d.id)).toEqual(savedDays.map(d => d.id));
  expect(updatedDays[0].lessons.map(l => l.title)).toEqual(["1장 거래", "2장 자본"]);
  expect(updatedDays[1].lessons.map(l => l.title)).toEqual(["3장 자산"]);
  expect(updatedDays.slice(2).every(d => d.lessons.length === 0)).toBe(true);
  await page.getByRole("link", { name: "공부 기록", exact: true }).click();
  for (const [memo, date, index] of [["테스트 lecture", shiftDay(today, -2), 1], ["테스트 review", today, 0]] as const) {
    await page.getByLabel("학습일 선택").fill(date);
    const row = page.getByRole("listitem").filter({ hasText: memo });
    await row.getByRole("button", { name: "수정", exact: true }).click();
    const editor = page.getByRole("dialog", { name: "공부 기록 수정" });
    await editor.getByLabel("계획 일차").selectOption(updatedDays[0].id);
    await editor.getByLabel("학습 차시").selectOption(updatedDays[0].lessons[index].id);
    await editor.getByRole("button", { name: "저장", exact: true }).click();
    await expect(editor).toHaveCount(0);
  }

  await page.getByRole("link", { name: "오늘의 공부", exact: true }).click();
  await expect(page.getByLabel("오늘의 과목")).toHaveValue(subjectId);
  await expect(page.getByText("1일차 · 2/2차시")).toBeVisible();
  await page.getByRole("button", { name: /2장 자본/ }).click();
  await page.getByRole("button", { name: "강의", exact: true }).click();
  await expect.poll(async () => {
    const latest = await state();
    const active = latest.sessions.find(s => s.startedAt && !s.endedAt);
    return !!active && active.lessonId === latest.plans.find(p => p.subjectId === subjectId)?.days[0].lessons[1].id;
  }).toBe(true);
  await expect.poll(async () => {
    const active = (await state()).sessions.find(s => s.startedAt && !s.endedAt);
    return active?.startedAt ? Date.now() - Date.parse(active.startedAt) : 0;
  }).toBeGreaterThan(1100);
  await page.getByRole("button", { name: "복습", exact: true }).click();
  await expect.poll(async () => {
    const active = (await state()).sessions.find(s => s.startedAt && !s.endedAt);
    return active?.activity === "review" && active.lessonId === updatedDays[0].lessons[1].id;
  }).toBe(true);
  await page.getByRole("button", { name: "종료", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "공부 기록" }).click();
  await page.getByRole("button", { name: "과목별 공부내역" }).click();
  await page.getByRole("button", { name: subject, exact: true }).click();
  await expect(page.getByRole("button", { name: "2일차", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("테스트 review")).toBeVisible();
  await page.getByRole("button", { name: "1일차", exact: true }).click();
  await expect(page.getByText("테스트 lecture")).toBeVisible();
  await expect(page.getByText("테스트 extra")).toHaveCount(0);
  await page.getByRole("button", { name: "틈공부", exact: true }).click();
  await expect(page.getByText("테스트 extra")).toBeVisible();
  await expect(page.getByText("테스트 review")).toHaveCount(0);

  await page.getByRole("link", { name: "과목과 설정" }).click();
  await page.getByLabel("시작 학습일", { exact: true }).fill(tomorrow);
  await page.getByLabel("종료 학습일", { exact: true }).fill(tomorrow);
  await page.getByLabel("휴식 사유").fill("일정 조정 여행");
  let preview = "";
  page.once("dialog", async dialog => { preview = dialog.message(); await dialog.accept(); });
  await page.getByRole("button", { name: "휴식 추가" }).click();
  await expect(page.getByLabel("일정 조정 여행 수정")).toBeVisible();
  expect(preview).toContain(tomorrow + " → " + later);
  await page.getByRole("link", { name: "공부 목표" }).click();
  await expect(page.getByRole("heading", { name: "학습 계획", exact: true })).toBeVisible();
  await openDay(later);
  await expect(page.getByRole("region", { name: subject + " 2일차", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "과목과 설정" }).click();
  page.once("dialog", async dialog => { preview = dialog.message(); await dialog.accept(); });
  await page.getByLabel("일정 조정 여행 삭제").click();
  await expect(page.getByLabel("일정 조정 여행 수정")).toHaveCount(0);
  expect(preview).toContain(later + " → " + tomorrow);
  await page.getByRole("link", { name: "공부 목표" }).click();
  await expect(page.getByRole("heading", { name: "학습 계획", exact: true })).toBeVisible();
  await openDay(tomorrow);
  await expect(page.getByRole("region", { name: subject + " 2일차", exact: true })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("지난 일차의 미달성을 남기고 같은 차시를 오늘 이어서 공부한다", async ({ page }) => {
  const today = studyDay();
  const initial: StudyState = (await (await page.request.get("/api/study")).json()).state;
  let sourceDay = shiftDay(today, -1);
  while (initial.rests.some(rest => rest.startDay <= sourceDay && sourceDay <= rest.endDay)) {
    sourceDay = shiftDay(sourceDay, -1);
  }
  const tomorrow = shiftDay(today, 1);
  const subject = "이월 검증 과목";
  const subjectId = "repeat-plan-subject";
  const firstDayId = "repeat-first-day";
  const lessonId = "repeat-lesson";

  await seed(page, { type: "subject.save", id: subjectId, categoryId: "stage-2", color: "#91d5c7", name: subject });
  await seed(page, { type: "plan.save", plan: { subjectId, startDay: sourceDay, days: [
    { id: firstDayId, lessons: [{ id: lessonId, title: "이어 듣는 강의" }, { id: "repeat-other-lesson", title: "다음 차시" }] },
    { id: "repeat-second-day", lessons: [] },
    { id: "repeat-third-day", lessons: [] },
  ] } });
  await seed(page, { type: "session.save", session: {
    id: "repeat-partial-session", subjectId, planDayId: firstDayId, lessonId, day: sourceDay,
    minutes: 20, startedAt: null, endedAt: null, memo: "강의 일부", mode: "main", activity: "lecture",
  } });

  await page.goto("/#goals");
  await expect(page.getByRole("heading", { name: "학습 계획" })).toBeVisible();
  const cell = (date: string, number: number) =>
    page.getByRole("button", { name: new RegExp(`^${date}.*${subject} ${number}일차`) });
  if (!await cell(sourceDay, 1).count()) await page.getByRole("button", { name: "이전 달", exact: true }).click();
  await cell(sourceDay, 1).click();
  await page.getByRole("region", { name: subject + " 1일차" }).getByRole("button", { name: "차시 편집" }).click();
  await page.getByRole("button", { name: "미달성 표시", exact: true }).click();
  await expect(cell(sourceDay, 1)).toHaveAccessibleName(/미달성/);

  await page.getByRole("region", { name: subject + " 1일차" }).getByRole("button", { name: "차시 편집" }).click();
  await page.getByRole("button", { name: "오늘 한 번 더 배치" }).click();
  const preview = page.getByRole("dialog", { name: "1일차를 오늘 한 번 더 배치할까?" });
  await expect(preview.getByText(/2일차 →/)).toBeVisible();
  const before = await (await page.request.get("/api/study")).json();
  await preview.getByRole("button", { name: "기존 계획 유지" }).click();
  await expect(preview).toHaveCount(0);
  expect((await (await page.request.get("/api/study")).json()).version).toBe(before.version);

  await page.getByRole("button", { name: "오늘 한 번 더 배치" }).click();
  await preview.getByRole("button", { name: "이월하고 이후 일정 순연" }).click();
  await expect(cell(today, 1)).toHaveAccessibleName(/이어서/);
  if (!await cell(tomorrow, 2).count()) await page.getByRole("button", { name: "다음 달", exact: true }).click();
  await expect(cell(tomorrow, 2)).toBeVisible();
  await page.reload();
  await expect(cell(today, 1)).toHaveAccessibleName(/이어서/);

  await page.getByRole("link", { name: "오늘의 공부", exact: true }).click();
  await page.getByLabel("오늘의 과목").selectOption(subjectId);
  await expect(page.getByLabel("계획 일차")).toHaveValue(firstDayId);
  const lesson = page.getByRole("button", { name: /이어 듣는 강의/ });
  await expect(lesson).toContainText("20분 공부");
  await expect(page.getByRole("button", { name: /다음 차시/ })).toBeVisible();
  await lesson.click();
  await expect(page.getByLabel("학습 차시")).toHaveValue(lessonId);
});
