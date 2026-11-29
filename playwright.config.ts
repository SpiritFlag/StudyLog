import { defineConfig } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { join } from "node:path";

const baseURL = "http://127.0.0.1:3018";
const outputDir = "test-results";
const database = join(process.cwd(), outputDir, "local-" + randomUUID() + ".sqlite");

const edgePath = join(process.env["ProgramFiles(x86)"] || "", "Microsoft", "Edge", "Application", "msedge.exe");
const installedEdge = process.platform === "win32" && existsSync(edgePath);

export default defineConfig({
  testDir: "./e2e",
  outputDir,
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL,
    locale: "ko-KR",
    timezoneId: "Asia/Seoul",
    viewport: { width: 1440, height: 1000 },
    channel: process.env.PLAYWRIGHT_CHANNEL || (installedEdge ? "msedge" : undefined),
    actionTimeout: 15_000,
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3018",
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      STUDYLOG_LOCAL: "1",
      STUDYLOG_LOCAL_DB: database,
      STUDYLOG_TEST_DIST: ".next-e2e",
      NEXT_TELEMETRY_DISABLED: "1",
      VERCEL: "",
    },
  },
});
