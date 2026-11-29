import type { NextConfig } from "next";
const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  distDir:
    process.env.STUDYLOG_TEST_DIST === ".next-e2e" ? ".next-e2e" : ".next",
};
export default config;
