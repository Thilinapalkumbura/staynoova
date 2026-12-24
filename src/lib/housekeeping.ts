import { prisma } from "./db";
import { notifyBookingStatus } from "./notify";

// Pending hotel requests the hotel hasn't answered in time are marked "expired", which frees
// the rooms. This runs lazily (at most every 30 s) from the pages and actions that read
// availability, so no separate cron job is needed.

export const REQUEST_EXPIRY_HOURS = Number(process.env.REQUEST_EXPIRY_HOURS ?? 48);
export const requestExpiry = () => new Date(Date.now() + REQUEST_EXPIRY_HOURS * 3_600_000);

let lastRun = 0;

export async function expireStaleRequests(force = false) {
  const now = Date.now();
  if (!force && now - lastRun < 30_000) return;
  lastRun = now;
  try {
    const stale = await prisma.booking.findMany({
      where: { status: "pending", expiresAt: { lt: new Date() } },
      select: { id: true },
    });
    for (const { id } of stale) {
      const res = await prisma.booking.updateMany({ where: { id, status: "pending" }, data: { status: "expired" } });
      if (res.count) await notifyBookingStatus(id, "admin", "expired");
    }
  } catch (e) {
    console.error("[housekeeping]", e);
  }
}
