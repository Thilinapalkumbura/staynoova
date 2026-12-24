/**
 * Rebuilds the browser-test database (staynoova_e2e) and loads the demo data.
 * Runs before the app is built, because the sitemap is generated at build time.
 * Safety: only ever touches a local database whose name ends in "_e2e".
 */
import { execSync } from "node:child_process";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { E2E_DATABASE_URL } from "./env";

async function main() {
  const url = new URL(E2E_DATABASE_URL);
  const dbName = url.pathname.slice(1);
  if (!dbName.endsWith("_e2e") || !["localhost", "127.0.0.1"].includes(url.hostname)) {
    throw new Error(`Refusing to reset "${dbName}" on ${url.hostname}: browser tests only use a local *_e2e database.`);
  }

  // Create the database if this Postgres volume predates it.
  const adminUrl = new URL(E2E_DATABASE_URL);
  adminUrl.pathname = "/postgres";
  const admin = new PrismaClient({ datasourceUrl: adminUrl.toString() });
  try {
    const rows = await admin.$queryRaw<unknown[]>`SELECT 1 FROM pg_database WHERE datname = ${dbName}`;
    if (rows.length === 0) await admin.$executeRawUnsafe(`CREATE DATABASE "${dbName}"`);
  } catch (e) {
    throw new Error(`Can't reach Postgres for the browser tests. Is it running? Try: npm run db:up\n${e}`);
  } finally {
    await admin.$disconnect();
  }

  const db = new PrismaClient({ datasourceUrl: E2E_DATABASE_URL });
  try {
    await db.$executeRawUnsafe("DROP SCHEMA IF EXISTS public CASCADE");
    await db.$executeRawUnsafe("CREATE SCHEMA public");
  } finally {
    await db.$disconnect();
  }

  const root = path.resolve(__dirname, "..");
  const env = { ...process.env, DATABASE_URL: E2E_DATABASE_URL, NODE_ENV: "development" as const };
  execSync("npx prisma migrate deploy", { cwd: root, env, stdio: "pipe" });
  execSync("npx tsx prisma/seed.ts", { cwd: root, env, stdio: "pipe" });
  console.log(`[e2e] ${dbName} reset and seeded`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
