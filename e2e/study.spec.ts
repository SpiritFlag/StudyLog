import { expect, test, devices, type Page } from "@playwright/test";
import { dayStartMs, shiftDay, studyDay } from "../src/lib/analytics";
import type { StudyState } from "../src/lib/study";

async function snapshot(page: Page): Promise<StudyState> {
  const response = await page.request.get("/api/study");
  expect(response.ok()).toBe(true);
  return (await response.json()).state;
}

function seoulInput(time: number) {
  return new Date(time + 9 * 3_600_000).toISOString().slice(0, 19);
}

async function addDuration(page: Page, day: string, subject: string, minutes: number) {
  await page.getByRole("button", { name: "기록 추가", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "공부 기록 추가" });
  await editor.getByRole("combobox", { name: "과목", exact: true }).selectOption({ label: subject });
  await editor.getByLabel("학습일", { exact: true }).fill(day);
  await editor.getByLabel("공부시간 (분)").fill(String(minutes));
  await editor.getByRole("button", { name: "저장", exact: true }).click();
  await expect(editor).toHaveCount(0);
}

async function checkWidth(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

test("기기 간 타이머, 과목 전환, 종료 시각 수정, 복기와 분석", async ({ page, browser, baseURL }, info) => {
  await page.goto("/");
  await page.getByRole("button", { name: "과목 등록", exact: true }).click();
  for (const subject of ["회계학", "마케팅원론", "인적자원관리"]) {
    await page.getByLabel("과목 이름").fill(subject);
    await page.getByRole("button", { name: "과목 추가", exact: true }).click();
    await expect(page.getByLabel(subject + " 수정")).toBeVisible();
  }

  const today = studyDay();
  const restDay = shiftDay(today, -1);
  await page.getByLabel("시작 학습일", { exact: true }).fill(restDay);
  await page.getByLabel("종료 학습일", { exact: true }).fill(restDay);
  await page.getByLabel("휴식 사유").fill("여행");
  await page.getByRole("button", { name: "휴식 추가" }).click();
  await expect(page.getByLabel("여행 수정")).toBeVisible();
  await page.getByRole("link", { name: "오늘의 공부", exact: true }).click();

  await addDuration(page, shiftDay(today, -3), "인적자원관리", 55);
  await addDuration(page, shiftDay(today, -2), "회계학", 80);
  await addDuration(page, restDay, "마케팅원론", 35);
  await addDuration(page, today, "회계학", 45);
  await addDuration(page, today, "인적자원관리", 23);
  const picker = page.getByRole("combobox", { name: "오늘의 과목" });
  await expect(picker.locator("option:checked")).toHaveText("인적자원관리");
  await picker.selectOption({ label: "회계학" });
  await expect(page.getByRole("heading", { name: "최근 7일" })).toHaveCount(1);
  await page.getByRole("button", { name: "강의", exact: true }).click();
  await expect(page.getByRole("button", { name: "종료", exact: true })).toBeVisible();
  const beforeSwitch = (await snapshot(page)).sessions.find(s => s.startedAt && !s.endedAt)!;
  expect(beforeSwitch.startedAt).toBeTruthy();
  expect(beforeSwitch.activity).toBe("lecture");
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("desktop-timer.png"), fullPage: true });

  const phone = await browser.newContext({ ...devices["Pixel 7"], baseURL, locale: "ko-KR", timezoneId: "Asia/Seoul" });
  try {
    const mobile = await phone.newPage();
    await mobile.goto("/");
    await expect(mobile.getByRole("button", { name: "종료", exact: true })).toBeVisible();
    expect((await snapshot(mobile)).sessions.find(s => s.startedAt && !s.endedAt)?.id).toBe(beforeSwitch.id);
    await checkWidth(mobile);
    await mobile.screenshot({ path: info.outputPath("mobile-timer.png"), fullPage: true });
    await mobile.getByRole("button", { name: "복습", exact: true }).click();
    await expect.poll(async () => (await snapshot(mobile)).sessions.find(s => s.startedAt && !s.endedAt)?.id)
      .not.toBe(beforeSwitch.id);
    const reviewing = (await snapshot(mobile)).sessions.find(s => s.startedAt && !s.endedAt)!;
    expect(reviewing.subjectId).toBe(beforeSwitch.subjectId);
    expect(reviewing.activity).toBe("review");
    expect((await snapshot(mobile)).sessions.find(s => s.id === beforeSwitch.id)!.endedAt).toBe(reviewing.startedAt);
    await mobile.getByRole("combobox", { name: "오늘의 과목" }).selectOption({ label: "마케팅원론" });
    await mobile.getByRole("button", { name: "틈공부", exact: true }).click();
    await expect.poll(async () => (await snapshot(mobile)).sessions.find(s => s.startedAt && !s.endedAt)?.id)
      .not.toBe(reviewing.id);
    const switched = await snapshot(mobile);
    const current = switched.sessions.find(s => s.startedAt && !s.endedAt)!;
    expect(switched.sessions.find(s => s.id === reviewing.id)!.endedAt).toBe(current.startedAt);
    expect(current.mode).toBe("side");
    expect(current.lessonId).toBeNull();
    expect(current.planDayId).toBeNull();
    const startMs = Date.parse(current.startedAt!);
    // Pick a real, past second later than the recorded start for the correction field.
    const correctedMs = (Math.floor(startMs / 1000) + 1) * 1000;
    await expect.poll(() => Date.now() - correctedMs).toBeGreaterThan(1200);
    await mobile.getByRole("button", { name: "종료", exact: true }).click();
    const stop = mobile.getByRole("dialog", { name: /마케팅원론 공부를 종료/ });
    await stop.getByRole("button", { name: "수정", exact: true }).click();
    await stop.getByLabel(/종료 시각/).fill(seoulInput(correctedMs));
    await stop.getByRole("button", { name: "수정한 시간으로 종료" }).click();
    await expect(stop).toHaveCount(0);
    const stopped = await snapshot(mobile);
    expect(stopped.sessions.find(s => s.id === current.id)?.endedAt).toBe(new Date(correctedMs).toISOString());

    const entry = mobile.getByRole("region", { name: "오늘의 공부내역" }).getByRole("listitem").filter({ hasText: "마케팅원론" });
    await entry.getByRole("button", { name: "메모 쓰기" }).click();
    const memo = mobile.getByRole("dialog", { name: "마케팅원론 공부 메모" });
    await memo.getByRole("textbox", { name: "메모" }).fill("다음에는 시장세분화 예제를 다시 풀기");
    await memo.getByRole("button", { name: "저장" }).click();
    await expect(entry.getByText("다음에는 시장세분화 예제를 다시 풀기")).toBeVisible();
  } finally {
    await phone.close();
  }

  await page.reload();
  await expect(page.getByText("다음에는 시장세분화 예제를 다시 풀기")).toBeVisible();
  await page.getByRole("link", { name: "학습 분석" }).click();
  await expect(page.getByRole("heading", { name: "누적 목표와 실제" })).toBeVisible();
  const restCell = page.getByRole("button", { name: new RegExp("^" + restDay + " · 35분") });
  await expect(restCell).toBeVisible();
  await expect(restCell).toHaveAccessibleName(/마케팅원론/);
  await expect(restCell).toHaveAccessibleName(/휴식/);
  await checkWidth(page);
  await page.screenshot({ path: info.outputPath("desktop-analysis.png"), fullPage: true });
  await page.getByRole("button", { name: "주별", exact: true }).click();
  await expect(page.getByRole("heading", { name: "주별 공부시간" })).toBeVisible();
  await page.getByRole("button", { name: "월별", exact: true }).click();
  await expect(page.getByRole("heading", { name: "월별 공부시간" })).toBeVisible();
  await restCell.click();
  await expect(page.getByLabel("학습일 선택")).toHaveValue(restDay);
  await expect(page.getByText("총시간으로 입력", { exact: false })).toBeVisible();

  // Add a timed record spanning the 05:00 boundary. The history shows a single memo on both dates.
  const crossDay = shiftDay(today, -4);
  await page.getByRole("button", { name: /기록 추가/ }).click();
  const edit = page.getByRole("dialog", { name: "공부 기록 추가" });
  await edit.getByRole("button", { name: "시작·종료 입력" }).click();
  const boundary = dayStartMs(crossDay);
  await edit.getByLabel(/시작 시각/).fill(seoulInput(boundary - 20 * 60_000));
  await edit.getByLabel("종료 시각", { exact: true }).fill(seoulInput(boundary + 20 * 60_000));
  await edit.getByLabel(/메모/).fill("새벽 경계 복기");
  await edit.getByRole("button", { name: "저장", exact: true }).click();
  await expect(edit).toHaveCount(0);
  for (const day of [shiftDay(crossDay, -1), crossDay]) {
    await page.getByLabel("학습일 선택").fill(day);
    const cross = page.getByRole("listitem").filter({ hasText: "새벽 경계 복기" });
    await expect(cross.getByText("40분", { exact: true })).toBeVisible();
    await expect(cross.getByText(/이 학습일 20분/)).toBeVisible();
  }
});
