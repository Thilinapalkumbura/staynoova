import type { Prisma } from "@prisma/client";
import { ACTIVE_STATUSES } from "./constants";
import { prisma } from "./db";
import { addDays, nightsBetween, todayUTC } from "./format";

type Db = Prisma.TransactionClient | typeof prisma;

/** Bookings that hold rooms during [checkIn, checkOut). The checkout day is free for the next guest. */
export const overlapping = (checkIn: Date, checkOut: Date) => ({
  status: { in: ACTIVE_STATUSES },
  checkIn: { lt: checkOut },
  checkOut: { gt: checkIn },
});

/**
 * How many rooms of each type are free for every night of [checkIn, checkOut).
 * Counts night by night (bookings + rooms the hotel has blocked), so two short bookings
 * in a long range don't double count.
 */
export async function roomAvailability(
  db: Db,
  rooms: { id: string; quantity: number }[],
  checkIn: Date,
  checkOut: Date,
  excludeBookingId?: string,
): Promise<Map<string, number>> {
  const result = new Map(rooms.map((r) => [r.id, r.quantity]));
  if (rooms.length === 0) return result;

  const bookings = await db.booking.findMany({
    where: {
      roomId: { in: rooms.map((r) => r.id) },
      ...overlapping(checkIn, checkOut),
      ...(excludeBookingId ? { id: { not: excludeBookingId } } : {}),
    },
    select: { roomId: true, checkIn: true, checkOut: true, rooms: true },
  });
  const blocks = await db.roomBlock.findMany({
    where: { roomId: { in: rooms.map((r) => r.id) }, startDate: { lt: checkOut }, endDate: { gt: checkIn } },
    select: { roomId: true, startDate: true, endDate: true, rooms: true },
  });
  const held = [
    ...bookings,
    ...blocks.map((b) => ({ roomId: b.roomId, checkIn: b.startDate, checkOut: b.endDate, rooms: b.rooms })),
  ];

  const nights = nightsBetween(checkIn, checkOut);
  for (const room of rooms) {
    const own = held.filter((b) => b.roomId === room.id);
    let peak = 0;
    for (let i = 0; i < nights; i++) {
      const night = addDays(checkIn, i);
      const used = own.reduce((sum, b) => (b.checkIn <= night && b.checkOut > night ? sum + b.rooms : sum), 0);
      peak = Math.max(peak, used);
    }
    result.set(room.id, Math.max(0, room.quantity - peak));
  }
  return result;
}

export type Rating = { avg: number; count: number };

export async function getRatings(listingIds: string[]): Promise<Map<string, Rating>> {
  if (listingIds.length === 0) return new Map();
  const rows = await prisma.review.groupBy({
    by: ["listingId"],
    where: { listingId: { in: listingIds } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.listingId, { avg: r._avg.rating ?? 0, count: r._count._all }]));
}

export async function getFavoriteIds(userId: string | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  const rows = await prisma.favorite.findMany({ where: { userId }, select: { listingId: true } });
  return new Set(rows.map((r) => r.listingId));
}

/** Guests can review a hotel once, after a completed, confirmed stay. */
export async function canReview(userId: string, listingId: string) {
  const [stay, existing] = await Promise.all([
    prisma.booking.findFirst({
      where: { userId, listingId, status: "confirmed", checkOut: { lte: todayUTC() } },
      select: { id: true },
    }),
    prisma.review.findFirst({ where: { userId, listingId }, select: { id: true } }),
  ]);
  return Boolean(stay) && !existing;
}

type Who = { id: string; role: string };

/** Admins manage every hotel; hosts manage their own (details, rooms, prices, staff). */
export const canManage = (user: Who, hotel: { hostId: string }) => user.role === "admin" || hotel.hostId === user.id;

/** The Staynoova team: admins and company staff. */
export const isTeam = (user: { role: string }) => user.role === "admin" || user.role === "staff";

/** Whether the user is on the hotel's own side: its host or one of its hotel staff. */
export async function worksAt(user: Who, hotel: { id: string; hostId: string }) {
  if (hotel.hostId === user.id) return true;
  const member = await prisma.hotelStaff.findUnique({
    where: { listingId_userId: { listingId: hotel.id, userId: user.id } },
    select: { id: true },
  });
  return Boolean(member);
}

/**
 * Who may answer a hotel's booking requests, cancel its bookings and message its guests:
 * the host, the hotel's staff, and the Staynoova team. Only canManage may change the hotel itself.
 */
export async function canHandleBookings(user: Who, hotel: { id: string; hostId: string }) {
  return isTeam(user) || (await worksAt(user, hotel));
}

/** Lowest room price, used as the hotel's "from" price. */
export const fromPrice = (rooms: { pricePerNight: number }[]) =>
  rooms.length ? Math.min(...rooms.map((r) => r.pricePerNight)) : null;
