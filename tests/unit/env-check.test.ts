import { describe, expect, it, vi } from "vitest";
import { checkEnvironment } from "@/lib/env-check";

const good = {
  APP_URL: "https://staynoova.com",
  SESSION_SECRET: "x".repeat(48),
  DATABASE_URL: "postgresql://u:p@db.internal:5432/railway",
  SMTP_HOST: "smtp.resend.com",
  S3_BUCKET: "staynoova-images",
  S3_PUBLIC_URL: "https://images.staynoova.com",
  GEOCODER_USER_AGENT: "Staynoova/1.0",
};

describe("startup configuration check", () => {
  it("passes a complete production configuration", () => {
    expect(checkEnvironment(good)).toMatchObject({ live: true, errors: [], warnings: [] });
  });

  it("refuses to start the live site with the development secret or a short secret", () => {
    expect(() => checkEnvironment({ ...good, SESSION_SECRET: "dev-only-secret-change-me-in-production-0123456789" })).toThrow(/development value/);
    expect(() => checkEnvironment({ ...good, SESSION_SECRET: "short" })).toThrow(/at least 32/);
  });

  it("refuses a non-Postgres database on the live site", () => {
    expect(() => checkEnvironment({ ...good, DATABASE_URL: "file:./dev.db" })).toThrow(/PostgreSQL/);
  });

  it("only warns about optional services", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const r = checkEnvironment({ ...good, SMTP_HOST: "", S3_BUCKET: "", GEOCODER_USER_AGENT: "" });
    expect(r.warnings).toHaveLength(3);
    expect(warn).toHaveBeenCalledTimes(3);
    warn.mockRestore();
  });

  it("never blocks local development", () => {
    expect(() => checkEnvironment({ ...good, APP_URL: "http://localhost:3000", SESSION_SECRET: "short" })).not.toThrow();
  });
});
