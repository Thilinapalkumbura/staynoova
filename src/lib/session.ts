import { createHash } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { prisma } from "./db";

const COOKIE = "session";
const MAX_AGE = 60 * 60 * 24 * 7; // 7 days

function secretKey() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("SESSION_SECRET must be set and at least 32 characters long");
  }
  return new TextEncoder().encode(secret);
}

/**
 * A short fingerprint of the user's password hash, stored in the session. Changing or resetting
 * the password changes it, which signs out every other device ("log out everywhere").
 */
const passwordVersion = (passwordHash: string | null) =>
  createHash("sha256").update(`pwv:${passwordHash ?? ""}`).digest("base64url").slice(0, 16);

export async function createSession(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
  if (!user) throw new Error("Can't create a session for a missing user");
  const token = await new SignJWT({ sub: userId, pwv: passwordVersion(user.passwordHash) })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secretKey());

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function deleteSession() {
  (await cookies()).delete(COOKIE);
}

async function readSession(): Promise<{ userId: string; pwv: string } | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ["HS256"] });
    return typeof payload.sub === "string" && typeof payload.pwv === "string" ? { userId: payload.sub, pwv: payload.pwv } : null;
  } catch {
    return null;
  }
}

/** The signed-in user, or null. Cached per request. Sessions from before a password change don't count. */
export const getCurrentUser = cache(async () => {
  const session = await readSession();
  if (!session) return null;
  const user = await prisma.user.findUnique({
    where: { id: session.userId },
    select: { id: true, name: true, email: true, role: true, emailVerified: true, passwordHash: true },
  });
  if (!user || passwordVersion(user.passwordHash) !== session.pwv) return null;
  // Never hand the password hash to the rest of the app.
  return { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: user.emailVerified };
});

/** The signed-in admin. Signed-out users go to login; non-admins get a 404. */
export async function requireAdmin(next = "/admin") {
  const user = await requireUser(next);
  if (user.role !== "admin") notFound();
  return user;
}

/** The signed-in admin or company staff member (the staff panel). Others get a 404. */
export async function requireTeam(next = "/admin") {
  const user = await requireUser(next);
  if (user.role !== "admin" && user.role !== "staff") notFound();
  return user;
}

/** The signed-in user; redirects to the login page when there is none. */
export async function requireUser(next?: string) {
  const user = await getCurrentUser();
  if (!user) redirect(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  return user;
}
