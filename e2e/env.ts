// Settings shared by the browser tests and the app server they start.

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_URL = `http://localhost:${E2E_PORT}`;
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://staynoova:staynoova@localhost:5434/staynoova_e2e";

/** Environment for the app under test: its own database, no real email, storage, social login or geocoding. */
export const serverEnv: Record<string, string> = {
  DATABASE_URL: E2E_DATABASE_URL,
  APP_URL: E2E_URL,
  SESSION_SECRET: "e2e-only-secret-0123456789-abcdefghijklmnopqrstuvwxyz",
  NEXT_DIST_DIR: ".next-e2e",
  SMTP_HOST: "",
  S3_BUCKET: "",
  S3_PUBLIC_URL: "",
  GOOGLE_CLIENT_ID: "",
  GOOGLE_CLIENT_SECRET: "",
  FACEBOOK_CLIENT_ID: "",
  FACEBOOK_CLIENT_SECRET: "",
  COMMISSION_PERCENT: "15",
  REQUEST_EXPIRY_HOURS: "48",
  // Nothing listens here, so address search fails fast instead of calling OpenStreetMap.
  GEOCODER_URL: "http://127.0.0.1:9/search",
  NEXT_TELEMETRY_DISABLED: "1",
};

/** Demo accounts created by prisma/seed.ts. */
export const PASSWORD = "password123";
export const USERS = {
  admin: "admin@staynoova.test",
  guest: "guest@staynoova.test",
  host1: "host1@staynoova.test",
  host3: "host3@staynoova.test",
  staff: "staff@staynoova.test",
  reception: "reception@staynoova.test",
} as const;
