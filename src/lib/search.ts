import type { Prisma } from "@prisma/client";
import { isAmenity, isCategory, MAX_NIGHTS, type Amenity, type Category } from "./constants";
import { prisma } from "./db";
import { nightsBetween, parseDay, todayUTC, toDay } from "./format";
import { expireStaleRequests } from "./housekeeping";
import { fromPrice, getRatings, roomAvailability } from "./listings";

export type RawParams = Record<string, string | string[] | undefined>;

export const SORTS = {
  recommended: "Recommended",
  price_asc: "Price: low to high",
  price_desc: "Price: high to low",
  rating: "Guest rating",
  stars: "Star rating",
} as const;
export type Sort = keyof typeof SORTS;

export type Search = {
  q: string;
  country: string; // slug
  category: Category | "";
  stars: number | null; // minimum
  checkIn: Date | null;
  checkOut: Date | null;
  guests: number | null;
  minPrice: number | null;
  maxPrice: number | null;
  amenities: Amenity[];
  sort: Sort;
};

export const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const many = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const posInt = (v: string | string[] | undefined) => {
  const n = Number(one(v));
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Valid future date range from params, or nulls. */
export function parseDates(sp: RawParams) {
  const checkIn = parseDay(one(sp.checkIn));
  const checkOut = parseDay(one(sp.checkOut));
  if (!checkIn || !checkOut || checkIn < todayUTC()) return { checkIn: null, checkOut: null };
  const n = nightsBetween(checkIn, checkOut);
  return n >= 1 && n <= MAX_NIGHTS ? { checkIn, checkOut } : { checkIn: null, checkOut: null };
}

export function parseSearch(sp: RawParams): Search {
  const category = one(sp.category);
  const sort = one(sp.sort);
  const stars = posInt(sp.stars);
  return {
    q: (one(sp.q) ?? "").trim().slice(0, 80),
    country: (one(sp.country) ?? "").slice(0, 80),
    category: isCategory(category) ? category : "",
    stars: stars && stars <= 5 ? stars : null,
    ...parseDates(sp),
    guests: posInt(sp.guests),
    minPrice: posInt(sp.minPrice),
    maxPrice: posInt(sp.maxPrice),
    amenities: many(sp.amenities).filter(isAmenity),
    sort: sort && sort in SORTS ? (sort as Sort) : "recommended",
  };
}

/** Finds hotels matching a search, with "from" price, rating and availability for the dates. */
export async function findHotels(s: Search, extraWhere: Prisma.ListingWhereInput = {}) {
  await expireStaleRequests();
  const and: Prisma.ListingWhereInput[] = [extraWhere];
  if (s.q) {
    and.push({
      OR: [{ city: { contains: s.q, mode: "insensitive" } }, { title: { contains: s.q, mode: "insensitive" } }, { country: { name: { contains: s.q, mode: "insensitive" } } }],
    });
  }
  if (s.country) and.push({ country: { slug: s.country } });
  if (s.category) and.push({ category: s.category });
  if (s.stars) and.push({ stars: { gte: s.stars } });
  // Amenities are stored as a JSON array string, so match the quoted value.
  for (const a of s.amenities) and.push({ amenities: { contains: JSON.stringify(a) } });
  if (s.minPrice || s.maxPrice) {
    and.push({
      rooms: { some: { pricePerNight: { ...(s.minPrice && { gte: s.minPrice }), ...(s.maxPrice && { lte: s.maxPrice }) } } },
    });
  }

  const hotels = await prisma.listing.findMany({
    where: { AND: and },
    include: { rooms: true, country: { select: { name: true, slug: true } } },
    orderBy: { createdAt: "asc" },
  });
  const ratings = await getRatings(hotels.map((h) => h.id));

  let results = await Promise.all(
    hotels.map(async (h) => {
      let roomsLeft: number | null = null;
      let fits = true;
      if (s.checkIn && s.checkOut) {
        const free = await roomAvailability(prisma, h.rooms, s.checkIn, s.checkOut);
        roomsLeft = [...free.values()].reduce((a, b) => a + b, 0);
        const capacity = h.rooms.reduce((sum, r) => sum + (free.get(r.id) ?? 0) * r.capacity, 0);
        fits = roomsLeft > 0 && capacity >= (s.guests ?? 1);
      } else if (s.guests) {
        fits = h.rooms.reduce((sum, r) => sum + r.quantity * r.capacity, 0) >= s.guests;
      }
      return { hotel: h, fromPrice: fromPrice(h.rooms), rating: ratings.get(h.id), roomsLeft, fits };
    }),
  );
  results = results.filter((r) => r.fits && r.hotel.rooms.length > 0);

  const price = (r: (typeof results)[number]) => r.fromPrice ?? 0;
  const score = (r: (typeof results)[number]) => r.rating?.avg ?? 0;
  if (s.sort === "price_asc") results.sort((a, b) => price(a) - price(b));
  if (s.sort === "price_desc") results.sort((a, b) => price(b) - price(a));
  if (s.sort === "rating") results.sort((a, b) => score(b) - score(a));
  if (s.sort === "stars") results.sort((a, b) => b.hotel.stars - a.hotel.stars || score(b) - score(a));
  return results;
}

/** Builds a query string from params, applying changes (undefined/"" removes a key). */
export function buildQuery(sp: RawParams, changes: RawParams = {}): string {
  const out = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...sp, ...changes })) {
    for (const item of many(v)) if (item !== "") out.append(k, item);
  }
  return out.toString();
}

/** Query string carrying only the trip details, for links to a hotel page. */
export function tripQuery(s: { checkIn: Date | null; checkOut: Date | null; guests: number | null }): string {
  const p = new URLSearchParams();
  if (s.checkIn && s.checkOut) {
    p.set("checkIn", toDay(s.checkIn));
    p.set("checkOut", toDay(s.checkOut));
  }
  if (s.guests) p.set("guests", String(s.guests));
  return p.toString();
}
