// Create (or promote) an admin from the terminal — needed for the very first admin on a new database.
//
//   npm run create-admin -- --email you@example.com --name "Your Name"
//
// You'll be asked for a password (min 8 characters). If the email already has an account,
// it is promoted to admin and its password is only changed if you enter one.

import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

const prisma = new PrismaClient();

function arg(name: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

/** Asks questions interactively, or reads answers line by line when input is piped (CI, scripts). */
async function prompter() {
  if (stdin.isTTY) {
    const rl = createInterface({ input: stdin, output: stdout });
    return { ask: (q: string) => rl.question(q), close: () => rl.close() };
  }
  let data = "";
  for await (const chunk of stdin) data += chunk;
  const lines = data.split(/\r?\n/);
  const ask = (q: string) => {
    stdout.write(q + "\n");
    return Promise.resolve(lines.shift() ?? "");
  };
  return { ask, close: () => {} };
}

async function main() {
  const rl = await prompter();
  const email = (arg("email") ?? (await rl.ask("Email: "))).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Please enter a valid email.");

  const existing = await prisma.user.findUnique({ where: { email } });
  const name = (arg("name") ?? (existing ? existing.name : await rl.ask("Name: "))).trim();
  if (name.length < 2) throw new Error("Please enter a name.");

  const password = await rl.ask(existing ? "New password (leave empty to keep the current one): " : "Password (min 8 characters): ");
  rl.close();
  if (password && password.length < 8) throw new Error("The password must have at least 8 characters.");
  if (!existing && !password) throw new Error("A password is required for a new account.");

  const passwordHash = password ? await bcrypt.hash(password, 10) : undefined;
  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: { role: "admin", name, ...(passwordHash ? { passwordHash } : {}), emailVerified: existing.emailVerified ?? new Date() },
    });
    console.log(`✓ ${email} is now an admin.`);
  } else {
    await prisma.user.create({ data: { email, name, role: "admin", passwordHash, emailVerified: new Date() } });
    console.log(`✓ Admin account created for ${email}. Log in at /login and open /admin.`);
  }
}

main()
  .catch((e) => {
    console.error(`✗ ${e instanceof Error ? e.message : e}`);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
