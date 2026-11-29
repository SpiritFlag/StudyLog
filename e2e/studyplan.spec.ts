import { expect, test, type Page } from "@playwright/test";
import { shiftDay, studyDay } from "../src/lib/dates";
import type { StudyAction, StudyState } from "../src/lib/study";

async function seed(page: Page, action: StudyAction) {
  const current = await (await page.request.get("/api/study")).json();
  const response = await page.request.post("/api/study", { data: { version: current.version, action } });
  expect(response.ok()).toBe(true);
}

test("빈 14일 계획 저장과 차시 편집, 실제 공부 기록 배정, 휴가 변경과 복원", async ({ page }) => {
  const today = studyDay();
  const tomorrow = shiftDay(today, 1);
  const later = shiftDay(today, 2);
  const subjectId = "plan-test-subject";
  const subject = "목표 검증 과목";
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
  await page.getByLabel("계획 과목").selectOption(subjectId);
  await page.getByRole("button", { name: "계획 만들기" }).click();
  await expect(page.getByLabel("계획 기간 (일)")).toHaveValue("14");
  await page.getByRole("button", { name: "계획 저장" }).click();
  const daySelect = page.getByLabel("계획 일차 선택");
  await expect(daySelect.locator("option")).toHaveCount(14);
  await page.reload();
  await page.getByLabel("계획 과목").selectOption(subjectId);
  await expect(daySelect.locator("option")).toHaveCount(14);
  await daySelect.selectOption({ index: 2 });
  await expect(page.getByText("아직 등록한 차시가 없어.", { exact: true })).toBeVisible();

  const state = async (): Promise<StudyState> => (await (await page.request.get("/api/study")).json()).state;
  const savedDays = (await state()).plans.find(p => p.subjectId === subjectId)!.days;
  expect(savedDays).toHaveLength(14);
  expect(savedDays.every(d => d.lessons.length === 0)).toBe(true);

  await daySelect.selectOption({ index: 1 });
  await page.getByRole("button", { name: "차시 편집", exact: true }).click();
  const dayTwo = page.getByRole("group", { name: "계획 2일차", exact: true });
  await expect(page.locator("fieldset")).toHaveCount(1);
  await dayTwo.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 2일차 1차시 이름").fill("3장 자산");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await expect(page.getByRole("region", { name: "3장 자산", exact: true })).toBeVisible();

  await page.getByRole("button", { name: "계획 편집" }).click();
  const dayOne = page.getByRole("group", { name: "계획 1일차", exact: true });
  await dayOne.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 1일차 1차시 이름").fill("1장 거래");
  await dayOne.getByRole("button", { name: "차시 추가", exact: true }).click();
  await page.getByLabel("계획 1일차 2차시 이름").fill("2장 자본");
  await page.getByLabel("계획 기간 (일)").fill("15");
  await page.getByLabel("계획 기간 (일)").press("Tab");
  await page.getByRole("button", { name: "계획 저장" }).click();
  await expect(daySelect.locator("option")).toHaveCount(15);
  const updatedDays = (await state()).plans.find(p => p.subjectId === subjectId)!.days;
  expect(updatedDays.slice(0, 14).map(d => d.id)).toEqual(savedDays.map(d => d.id));
  expect(updatedDays[0].lessons.map(l => l.title)).toEqual(["1장 거래", "2장 자본"]);
  expect(updatedDays[1].lessons.map(l => l.title)).toEqual(["3장 자산"]);
  expect(updatedDays.slice(2).every(d => d.lessons.length === 0)).toBe(true);
  await daySelect.selectOption({ index: 0 });
  const first = page.getByRole("region", { name: "1장 거래", exact: true });
  const second = page.getByRole("region", { name: "2장 자본", exact: true });
  const lecture = page.getByRole("listitem").filter({ hasText: "테스트 lecture" });
  const review = page.getByRole("listitem").filter({ hasText: "테스트 review" });
  await lecture.dragTo(first);
  await expect(first).toHaveAttribute("data-done", "true");
  await review.dragTo(first);
  await expect(first.getByText("49분", { exact: true })).toBeVisible();
  await lecture.getByRole("button", { name: "차시 배정" }).click();
  await lecture.getByLabel("이동할 차시").selectOption({ label: "1일차 · 2차시 · 2장 자본" });
  await expect(second.getByText("테스트 lecture")).toBeVisible();
  await expect(first.getByText("12분", { exact: true })).toBeVisible();
  await expect(page.getByText("테스트 extra")).toHaveCount(0);

  await page.getByRole("link", { name: "오늘의 공부", exact: true }).click();
  await page.getByLabel("오늘의 과목").selectOption(subjectId);
  await expect(page.getByText("1일차 · 2/2차시")).toBeVisible();
  await page.getByRole("button", { name: /2장 자본/ }).click();
  await page.getByRole("button", { name: "본공부 시작", exact: true }).click();
  await expect.poll(async () => {
    const latest = await state();
    const active = latest.sessions.find(s => s.startedAt && !s.endedAt);
    return !!active && active.lessonId === latest.plans.find(p => p.subjectId === subjectId)?.days[0].lessons[1].id;
  }).toBe(true);
  await expect.poll(async () => {
    const active = (await state()).sessions.find(s => s.startedAt && !s.endedAt);
    return active?.startedAt ? Date.now() - Date.parse(active.startedAt) : 0;
  }).toBeGreaterThan(1100);
  await page.getByRole("button", { name: "종료", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "확인", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("link", { name: "공부 기록" }).click();
  await page.getByRole("button", { name: "과목별 공부내역" }).click();
  await page.getByLabel("기록을 볼 과목").selectOption(subjectId);
  await expect(page.getByRole("heading", { name: "2일차", exact: true })).toBeVisible();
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
  await page.getByLabel("계획 과목").selectOption(subjectId);
  await expect(daySelect.locator("option").nth(1)).toHaveText("2일차 · " + later);
  await page.getByRole("link", { name: "과목과 설정" }).click();
  page.once("dialog", async dialog => { preview = dialog.message(); await dialog.accept(); });
  await page.getByLabel("일정 조정 여행 삭제").click();
  await expect(page.getByLabel("일정 조정 여행 수정")).toHaveCount(0);
  expect(preview).toContain(later + " → " + tomorrow);
  await page.getByRole("link", { name: "공부 목표" }).click();
  await page.getByLabel("계획 과목").selectOption(subjectId);
  await expect(daySelect.locator("option").nth(1)).toHaveText("2일차 · " + tomorrow);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
