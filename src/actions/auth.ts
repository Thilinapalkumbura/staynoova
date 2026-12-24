"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { notifyWelcome, sendPasswordResetEmail, sendVerificationEmail } from "@/lib/notify";
import { clientIp, rateLimit, TOO_MANY } from "@/lib/rateLimit";
import { createSession, deleteSession, getCurrentUser } from "@/lib/session";
import { consumeToken, createToken } from "@/lib/tokens";

export type AuthState =
  | { error?: string; ok?: string; fieldErrors?: Record<string, string[] | undefined>; values?: { name?: string; email?: string } }
  | undefined;

const MIN = 60_000;

// Compared against when the email has no password, so a login takes as long whether or not the
// account exists (otherwise response times reveal which emails are registered).
const DUMMY_HASH = bcrypt.hashSync("staynoova-timing-equaliser", 10);

/** Only allow same-site relative redirects. */
function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
}

const email = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email"));
const password = z.string().min(8, "Use at least 8 characters").max(100);

const SignupSchema = z.object({ name: z.string().trim().min(2, "Enter your name").max(80), email, password });
const LoginSchema = z.object({ email, password: z.string().min(1, "Enter your password") });

export async function signup(_: AuthState, fd: FormData): Promise<AuthState> {
  const values = { name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? "") };
  if (!rateLimit(`signup:${await clientIp()}`, 5, 15 * MIN)) return { error: TOO_MANY, values };

  const parsed = SignupSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  const { name, email, password } = parsed.data;
  if (await prisma.user.findUnique({ where: { email } })) {
    return { fieldErrors: { email: ["An account with this email already exists. Log in or reset your password."] }, values };
  }
  const user = await prisma.user.create({ data: { name, email, passwordHash: await bcrypt.hash(password, 10) } });
  await createSession(user.id);
  const token = await createToken(user.id, "verify");
  after(async () => {
    await notifyWelcome(user);
    await sendVerificationEmail(user, token);
  });
  redirect(safeNext(fd.get("next")));
}

export async function login(_: AuthState, fd: FormData): Promise<AuthState> {
  const values = { email: String(fd.get("email") ?? "") };
  const parsed = LoginSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };

  // Limit by IP and by account to slow down password guessing.
  const ip = await clientIp();
  if (!rateLimit(`login-ip:${ip}`, 20, 15 * MIN) || !rateLimit(`login:${parsed.data.email}`, 8, 15 * MIN)) {
    return { error: TOO_MANY, values };
  }

  const user = await prisma.user.findUnique({ where: { email: parsed.data.email } });
  const matches = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
  const ok = Boolean(user?.passwordHash) && matches;
  if (!user || !ok) {
    const hint = user && !user.passwordHash ? " This account uses Google or Facebook sign-in." : "";
    return { error: `Incorrect email or password.${hint}`, values };
  }
  await createSession(user.id);
  redirect(safeNext(fd.get("next")));
}

export async function logout() {
  await deleteSession();
  redirect("/");
}

// ---------- Password reset ----------

export async function requestPasswordReset(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = email.safeParse(fd.get("email") ?? "");
  if (!parsed.success) return { fieldErrors: { email: ["Enter a valid email"] } };
  if (!rateLimit(`reset-ip:${await clientIp()}`, 5, 15 * MIN) || !rateLimit(`reset:${parsed.data}`, 3, 15 * MIN)) {
    return { error: TOO_MANY };
  }
  const user = await prisma.user.findUnique({ where: { email: parsed.data } });
  if (user) {
    const token = await createToken(user.id, "reset");
    after(() => sendPasswordResetEmail(user, token));
  }
  // Same answer either way, so this can't be used to find out who has an account.
  return { ok: "If an account exists for that email, we've sent a link to reset the password. Check your inbox." };
}

export async function resetPassword(_: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = z
    .object({ password, confirm: z.string() })
    .refine((d) => d.password === d.confirm, { message: "Passwords don't match", path: ["confirm"] })
    .safeParse({ password: fd.get("password") ?? "", confirm: fd.get("confirm") ?? "" });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors };
  if (!rateLimit(`reset-use:${await clientIp()}`, 10, 15 * MIN)) return { error: TOO_MANY };

  const userId = await consumeToken(String(fd.get("token") ?? ""), ["reset", "invite"]);
  if (!userId) return { error: "This reset link is invalid or has expired. Please request a new one." };

  await prisma.user.update({
    where: { id: userId },
    // Clicking the emailed link also proves the address is theirs.
    data: { passwordHash: await bcrypt.hash(parsed.data.password, 10), emailVerified: new Date() },
  });
  await prisma.authToken.deleteMany({ where: { userId, type: { in: ["reset", "invite"] } } });
  await createSession(userId);
  redirect("/?reset=1");
}

// ---------- Email verification ----------

export async function resendVerification(): Promise<AuthState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (user.emailVerified) return { ok: "Your email is already confirmed." };
  if (!rateLimit(`verify:${user.id}`, 3, 15 * MIN)) return { error: TOO_MANY };
  const token = await createToken(user.id, "verify");
  after(() => sendVerificationEmail(user, token));
  return { ok: `We've sent a new link to ${user.email}.` };
}
