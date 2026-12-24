import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./db";

// One-time tokens for email verification, password reset and admin invitations.
// The raw token only ever goes into the emailed link; the database stores its SHA-256 hash.

export type TokenType = "verify" | "reset" | "invite";
const TTL_HOURS: Record<TokenType, number> = { verify: 48, reset: 1, invite: 24 * 7 };
const matches = (type: string, want: TokenType | TokenType[]) => (Array.isArray(want) ? want : [want]).includes(type as TokenType);

const hash = (raw: string) => createHash("sha256").update(raw).digest("hex");

export async function createToken(userId: string, type: TokenType): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  // Only the newest link of each type works.
  await prisma.authToken.deleteMany({ where: { userId, type, usedAt: null } });
  await prisma.authToken.create({
    data: { userId, type, tokenHash: hash(raw), expiresAt: new Date(Date.now() + TTL_HOURS[type] * 3_600_000) },
  });
  return raw;
}

/** Marks a valid token as used and returns its user id; null if invalid, expired or used. */
export async function consumeToken(raw: string, type: TokenType | TokenType[]): Promise<string | null> {
  if (!raw || raw.length > 200) return null;
  const token = await prisma.authToken.findUnique({ where: { tokenHash: hash(raw) } });
  if (!token || !matches(token.type, type) || token.usedAt || token.expiresAt < new Date()) return null;
  // updateMany with usedAt: null makes this single-use even under concurrent requests.
  const res = await prisma.authToken.updateMany({ where: { id: token.id, usedAt: null }, data: { usedAt: new Date() } });
  return res.count === 1 ? token.userId : null;
}

/** Checks a token without using it (to show the reset form). */
export async function peekToken(raw: string, type: TokenType | TokenType[]): Promise<boolean> {
  if (!raw || raw.length > 200) return false;
  const token = await prisma.authToken.findUnique({ where: { tokenHash: hash(raw) } });
  return Boolean(token && matches(token.type, type) && !token.usedAt && token.expiresAt >= new Date());
}
