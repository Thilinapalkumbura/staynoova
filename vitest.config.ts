import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/globalSetup.ts"],
    setupFiles: ["tests/setup.ts"],
    // All integration tests share one test database, so run test files one at a time.
    fileParallelism: false,
    testTimeout: 20_000,
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/actions/**", "src/app/**/route.ts", "src/app/sitemap.ts", "src/app/robots.ts"],
      reporter: ["text", "html"],
      // The release check (npm run verify) fails if coverage drops below these,
      // so new code has to come with tests. Raise them as coverage improves; never lower them to pass.
      thresholds: { statements: 97, lines: 97, functions: 95, branches: 82 },
    },
    // Hide the app's expected "[email] …" log lines; real failures still show.
    onConsoleLog: (log) => (log.startsWith("[email]") ? false : undefined),
    env: {
      // A separate database (staynoova_test): tests never touch the dev or production data.
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgresql://staynoova:staynoova@localhost:5434/staynoova_test",
      SESSION_SECRET: "test-only-secret-0123456789-abcdefghijklmnopqrstuvwxyz",
      APP_URL: "http://test.local",
      SMTP_HOST: "",
      S3_BUCKET: "",
      S3_PUBLIC_URL: "",
      GOOGLE_CLIENT_ID: "",
      GOOGLE_CLIENT_SECRET: "",
      FACEBOOK_CLIENT_ID: "",
      FACEBOOK_CLIENT_SECRET: "",
      COMMISSION_PERCENT: "15",
      REQUEST_EXPIRY_HOURS: "48",
    },
  },
});
