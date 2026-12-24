import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { addDays, todayUTC } from "@/lib/format";
import { createSession } from "@/lib/session";
import { cookieJar } from "./next";

/** Deletes every row, child tables first. */
export async function resetDb() {
  await prisma.$transaction([
    prisma.hotelStaff.deleteMany(),
    prisma.message.deleteMany(),
    prisma.authToken.deleteMany(),
    prisma.account.deleteMany(),
    prisma.emailLog.deleteMany(),
    prisma.tourBooking.deleteMany(),
    prisma.itineraryDay.deleteMany(),
    prisma.itinerary.deleteMany(),
    prisma.favorite.deleteMany(),
    prisma.review.deleteMany(),
    prisma.booking.deleteMany(),
    prisma.roomRate.deleteMany(),
    prisma.roomBlock.deleteMany(),
    prisma.room.deleteMany(),
    prisma.listing.deleteMany(),
    prisma.country.deleteMany(),
    prisma.user.deleteMany(),
  ]);
}

/** A calendar day relative to today (UTC midnight), like the app stores dates. */
export const day = (offset: number) => addDays(todayUTC(), offset);
export const ymd = (offset: number) => day(offset).toISOString().slice(0, 10);

let n = 0;
const uniq = () => `${Date.now().toString(36)}${(n++).toString(36)}`;

export const PASSWORD = "password123";
let hash: string | undefined;

export async function makeUser(data: { name?: string; email?: string; role?: string; verified?: boolean; password?: string | null } = {}) {
  hash ??= await bcrypt.hash(PASSWORD, 4);
  return prisma.user.create({
    data: {
      name: data.name ?? "Test User",
      email: data.email ?? `user-${uniq()}@test.local`,
      role: data.role ?? "user",
      passwordHash: data.password === null ? null : data.password ? await bcrypt.hash(data.password, 4) : hash,
      emailVerified: data.verified === false ? null : new Date(),
    },
  });
}

export async function makeCountry(name = `Country ${uniq()}`) {
  return prisma.country.create({ data: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-") } });
}

/** A hotel with one room type (price 100, sleeps 2, `quantity` rooms). */
export async function makeHotel(
  opts: { hostId: string; countryId?: string; quantity?: number; price?: number; capacity?: number; policy?: string; city?: string; lat?: number; lng?: number } ,
) {
  const countryId = opts.countryId ?? (await makeCountry()).id;
  return prisma.listing.create({
    data: {
      title: `Hotel ${uniq()}`,
      description: "A lovely test hotel with comfortable rooms.",
      city: opts.city ?? "Testville",
      countryId,
      category: "Boutique",
      stars: 4,
      hostId: opts.hostId,
      cancellationPolicy: opts.policy ?? "flexible",
      latitude: opts.lat ?? null,
      longitude: opts.lng ?? null,
      images: JSON.stringify(["https://example.com/a.jpg"]),
      amenities: JSON.stringify(["Free Wifi"]),
      rooms: {
        create: { name: "Double", pricePerNight: opts.price ?? 100, capacity: opts.capacity ?? 2, quantity: opts.quantity ?? 2, beds: "1 double bed" },
      },
    },
    include: { rooms: true, country: true },
  });
}

export async function makeBooking(data: {
  hotel: { id: string; rooms: { id: string }[] };
  userId: string;
  from: number;
  nights: number;
  rooms?: number;
  status?: string;
  expiresAt?: Date | null;
}) {
  return prisma.booking.create({
    data: {
      listingId: data.hotel.id,
      roomId: data.hotel.rooms[0].id,
      userId: data.userId,
      checkIn: day(data.from),
      checkOut: day(data.from + data.nights),
      rooms: data.rooms ?? 1,
      guests: 1,
      totalPrice: 100 * data.nights,
      status: data.status ?? "confirmed",
      expiresAt: data.expiresAt ?? null,
    },
  });
}

/** Makes the next action run as this user (sets a real signed session cookie). */
export async function loginAs(user: { id: string }) {
  cookieJar.clear();
  await createSession(user.id);
}
export const logout = () => cookieJar.clear();

/** Builds FormData; arrays become repeated fields. */
export function form(fields: Record<string, string | number | (string | File)[] | File | undefined>) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) {
    if (v === undefined) continue;
    for (const item of Array.isArray(v) ? v : [v]) fd.append(k, item instanceof File ? item : String(item));
  }
  return fd;
}

export const emails = () => prisma.emailLog.findMany({ orderBy: { createdAt: "asc" } });
export const tokenFromEmail = (text: string) => decodeURIComponent(/token=([A-Za-z0-9_%-]+)/.exec(text)![1]);
