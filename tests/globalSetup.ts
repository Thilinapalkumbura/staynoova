import { execSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? "postgresql://staynoova:staynoova@localhost:5434/staynoova_test";

/**
 * Rebuilds the test database from the migrations before each run.
 * Safety: refuses to run unless the database name ends in "_test" and it is on this machine,
 * so it can never wipe the dev or production database.
 */
export default async function setup() {
  const url = new URL(TEST_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith("_test") || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`Refusing to reset "${dbName}" on ${url.hostname}: tests only run against a local *_test database.`);
  }

  const prisma = new PrismaClient({ datasourceUrl: TEST_DATABASE_URL });
  try {
    await prisma.$executeRawUnsafe("DROP SCHEMA IF EXISTS public CASCADE");
    await prisma.$executeRawUnsafe("CREATE SCHEMA public");
  } catch (e) {
    throw new Error(`Can't reach the test database. Is Postgres running? Try: npm run db:up\n${e}`);
  } finally {
    await prisma.$disconnect();
  }
  execSync("npx prisma migrate deploy", {
    cwd: path.resolve(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: TEST_DATABASE_URL },
    stdio: "pipe",
  });
}
