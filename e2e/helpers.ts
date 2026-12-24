import { expect, type Page } from "@playwright/test";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL, PASSWORD } from "./env";

/** Direct access to the browser-test database, to find records and check what the app saved. */
export const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });

/** Saved sign-ins made by auth.setup.ts. */
export const authFile = (role: string) => `e2e/.auth/${role}.json`;

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** A date `days` from today as YYYY-MM-DD (UTC, like the app). */
export function day(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** A unique suffix so tests that create records never collide. */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Accepts the browser's confirm() dialog for the next action (used by Decline / Cancel buttons). */
export function acceptNextDialog(page: Page) {
  page.once("dialog", (d) => void d.accept());
}
