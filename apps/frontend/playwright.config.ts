import { defineConfig, type ReporterDescription } from "@playwright/test";

const reporters: ReporterDescription[] = process.env.PLAYWRIGHT_JSON_OUTPUT
  ? [["line"], ["json", { outputFile: process.env.PLAYWRIGHT_JSON_OUTPUT }]]
  : [["line"]];

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: reporters,
  workers: 1,
  outputDir: process.env.PLAYWRIGHT_OUTPUT_DIR ?? "test-results",
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:5173",
    headless: true,
    launchOptions: {
      args: ["--disable-dev-shm-usage", "--no-sandbox"],
      executablePath: process.env.PLAYWRIGHT_CHROME_EXECUTABLE ?? "/usr/bin/google-chrome",
    },
    locale: "pt-BR",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
    viewport: {
      width: 1600,
      height: 1400,
    },
    timezoneId: "America/Sao_Paulo",
  },
});
