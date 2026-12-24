import { headers } from "next/headers";

// Simple in-memory sliding-window rate limiter. Good for a single server; for several
// instances, move the counters to Redis or the database.

const hits = new Map<string, number[]>();

/**
 * The visitor's IP, for rate limits. Only trusts what our own proxy adds:
 * - TRUSTED_IP_HEADER (e.g. "cf-connecting-ip" once the Cloudflare proxy is on) when set;
 * - otherwise the LAST X-Forwarded-For entry, which Railway's proxy appends. Earlier entries
 *   come from the visitor and can be faked to dodge the limits.
 */
export async function clientIp(): Promise<string> {
  const h = await headers();
  const trusted = process.env.TRUSTED_IP_HEADER?.trim().toLowerCase();
  if (trusted) return h.get(trusted)?.trim() || "unknown";
  const forwarded = h.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return forwarded?.at(-1) || h.get("x-real-ip")?.trim() || "local";
}

/** Returns true when the action is allowed, false when the limit is hit. */
export function rateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  // Keep memory bounded.
  if (hits.size > 10_000) for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
  return true;
}

/** Clears all counters (used by tests). */
export const resetRateLimits = () => hits.clear();

export const TOO_MANY ="Too many attempts. Please wait a few minutes and try again.";
