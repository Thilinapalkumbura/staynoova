import { z } from "zod";
import { CATEGORIES, isAmenity } from "./constants";
import { parseDay, toDay } from "./format";
import { POLICIES } from "./policies";
import { checkImages, filesFrom, saveImages } from "./uploads";

// Shared validation for the hotel / room / country / tour forms (used by host and admin).
// Uploaded files are written to storage only after every other field is valid.

export type FormValues = Record<string, string | string[]>;
export type FormState =
  | { error?: string; ok?: string; fieldErrors?: Record<string, string[] | undefined>; values?: FormValues }
  | undefined;
type Errors = Record<string, string[] | undefined>;
type Parsed<T> = { ok: true; data: T } | { ok: false; state: FormState };

const int = (min: number, max: number) => z.coerce.number().int("Whole numbers only").min(min).max(max);
const text = (min: number, max: number, msg: string) => z.string().trim().min(min, msg).max(max);
const lines = (v: FormDataEntryValue | null) =>
  String(v ?? "")
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

const imageRef = z.union(
  [z.url({ protocol: /^https?$/ }), z.string().regex(/^\/uploads\/[0-9a-f-]{36}\.(jpg|png|webp|gif)$/)],
  "Each image must be an http(s) URL",
);

/** Form values to send back on error, without File objects. */
function valuesOf(fd: FormData, multi: string[] = []): FormValues {
  const out: FormValues = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) out[k] = v;
  for (const k of multi) out[k] = fd.getAll(k).filter((v): v is string => typeof v === "string");
  return out;
}

/** Validates image URLs + uploads, then (if no other errors) saves the uploads. */
async function finish<T>(
  fd: FormData,
  result: z.ZodSafeParseResult<T>,
  extra: Errors,
  images: { urls: string[]; min: number; max: number },
  multi: string[],
  build: (data: T, images: string[]) => object,
): Promise<Parsed<Record<string, unknown>>> {
  const errors: Errors = { ...(result.success ? {} : z.flattenError(result.error).fieldErrors), ...extra };
  const files = filesFrom(fd, "imageFiles");
  const urlCheck = z.array(imageRef).safeParse(images.urls);
  const total = images.urls.length + files.length;
  const fileError = await checkImages(files);
  if (!urlCheck.success) errors.images = ["Each image must be an http(s) URL"];
  else if (fileError) errors.images = [fileError];
  else if (total < images.min) errors.images = ["Add at least one photo (upload or URL)"];
  else if (total > images.max) errors.images = [`Up to ${images.max} photos`];

  const hasErrors = Object.values(errors).some((e) => e?.length);
  if (!result.success || hasErrors) {
    return { ok: false, state: { error: "Please fix the highlighted fields.", fieldErrors: errors, values: valuesOf(fd, multi) } };
  }
  const uploaded = await saveImages(files);
  return { ok: true, data: build(result.data, [...images.urls, ...uploaded]) as Record<string, unknown> };
}

// ---------- Hotel ----------

const HotelSchema = z.object({
  title: text(3, 100, "Enter the hotel name"),
  description: text(20, 3000, "Use at least 20 characters"),
  city: text(2, 60, "Enter a city"),
  category: z.enum(CATEGORIES, "Choose a type"),
  stars: int(1, 5),
  address: z.string().trim().max(200),
  checkInTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM"),
  checkOutTime: z.string().regex(/^\d{2}:\d{2}$/, "Use HH:MM"),
  cancellationPolicy: z.enum(Object.keys(POLICIES) as [keyof typeof POLICIES], "Choose a cancellation policy"),
});
export type HotelData = z.infer<typeof HotelSchema> & {
  images: string;
  amenities: string;
  latitude: number | null;
  longitude: number | null;
};

/** Optional map position: both empty, or both valid numbers. */
function parseCoords(fd: FormData): { latitude: number | null; longitude: number | null; error?: string } {
  const la = String(fd.get("latitude") ?? "").trim();
  const ln = String(fd.get("longitude") ?? "").trim();
  if (!la && !ln) return { latitude: null, longitude: null };
  const lat = Number(la);
  const lng = Number(ln);
  if (!la || !ln || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return { latitude: null, longitude: null, error: "Enter a valid latitude (-90 to 90) and longitude (-180 to 180), or clear both." };
  }
  return { latitude: lat, longitude: lng };
}

export async function parseHotelForm(fd: FormData, extra: Errors = {}): Promise<Parsed<HotelData>> {
  const amenities = fd.getAll("amenities").filter(isAmenity);
  const coords = parseCoords(fd);
  return finish(
    fd,
    HotelSchema.safeParse(Object.fromEntries(fd)),
    { ...extra, ...(coords.error ? { location: [coords.error] } : {}) },
    { urls: lines(fd.get("images")), min: 1, max: 15 },
    ["amenities"],
    (d, images) => ({
      ...d,
      images: JSON.stringify(images),
      amenities: JSON.stringify(amenities),
      latitude: coords.latitude,
      longitude: coords.longitude,
    }),
  ) as Promise<Parsed<HotelData>>;
}

// ---------- Room ----------

const RoomSchema = z.object({
  name: text(2, 80, "Enter a room name"),
  description: z.string().trim().max(1000),
  beds: z.string().trim().max(100),
  pricePerNight: int(1, 100_000),
  capacity: int(1, 20),
  quantity: int(1, 500),
});
export type RoomData = z.infer<typeof RoomSchema> & { images: string };

export async function parseRoomForm(fd: FormData): Promise<Parsed<RoomData>> {
  return finish(
    fd,
    RoomSchema.safeParse(Object.fromEntries(fd)),
    {},
    { urls: lines(fd.get("images")), min: 0, max: 10 },
    [],
    (d, images) => ({ ...d, images: JSON.stringify(images) }),
  ) as Promise<Parsed<RoomData>>;
}

// ---------- Country ----------

const CountrySchema = z.object({
  name: text(2, 60, "Enter the country name"),
  description: z.string().trim().max(2000),
});
export type CountryData = z.infer<typeof CountrySchema> & { image: string };

export async function parseCountryForm(fd: FormData): Promise<Parsed<CountryData>> {
  return finish(
    fd,
    CountrySchema.safeParse(Object.fromEntries(fd)),
    {},
    { urls: lines(fd.get("images")), min: 0, max: 1 },
    [],
    (d, images) => ({ ...d, image: images[0] ?? "" }),
  ) as Promise<Parsed<CountryData>>;
}

// ---------- Tour (itinerary) ----------

const TourSchema = z.object({
  title: text(5, 120, "Use at least 5 characters"),
  summary: text(10, 300, "Use at least 10 characters"),
  description: text(20, 5000, "Use at least 20 characters"),
  pricePerPerson: int(1, 1_000_000),
  maxGroupSize: int(1, 500),
});
const DaySchema = z.object({
  title: text(2, 120, "Every day needs a title"),
  description: z.string().trim().max(2000),
  city: z.string().trim().max(60),
  listingId: z.string().nullable(),
});
export type TourDay = z.infer<typeof DaySchema> & { day: number };
export type TourData = z.infer<typeof TourSchema> & {
  departures: string;
  images: string;
  highlights: string;
  included: string;
  published: boolean;
  days: TourDay[];
};

export async function parseTourForm(fd: FormData, extra: Errors = {}): Promise<Parsed<TourData>> {
  const titles = fd.getAll("dayTitle").map(String);
  const descs = fd.getAll("dayDescription").map(String);
  const cities = fd.getAll("dayCity").map(String);
  const hotels = fd.getAll("dayHotel").map(String);
  const days: TourDay[] = [];
  const dayErrors: string[] = [];
  titles.forEach((title, i) => {
    const d = DaySchema.safeParse({ title, description: descs[i] ?? "", city: cities[i] ?? "", listingId: hotels[i] || null });
    if (d.success) days.push({ ...d.data, day: i + 1 });
    else dayErrors.push(`Day ${i + 1}: ${d.error.issues[0]?.message}`);
  });
  if (titles.length === 0) dayErrors.push("Add at least one day");
  const departureLines = lines(fd.get("departures"));
  const departures = [...new Set(departureLines.map((l) => parseDay(l)).filter((d): d is Date => d !== null).map(toDay))].sort();
  const badDepartures = departureLines.length !== departures.length && departureLines.some((l) => !parseDay(l));
  const errors: Errors = {
    ...extra,
    ...(dayErrors.length ? { days: dayErrors } : {}),
    ...(badDepartures ? { departures: ["Use one date per line in YYYY-MM-DD format"] } : {}),
  };

  return finish(
    fd,
    TourSchema.safeParse(Object.fromEntries(fd)),
    errors,
    { urls: lines(fd.get("images")), min: 1, max: 15 },
    ["dayTitle", "dayDescription", "dayCity", "dayHotel"],
    (d, images) => ({
      ...d,
      departures: JSON.stringify(departures),
      images: JSON.stringify(images),
      highlights: JSON.stringify(lines(fd.get("highlights")).slice(0, 20)),
      included: JSON.stringify(lines(fd.get("included")).slice(0, 30)),
      published: fd.get("published") === "on",
      days,
    }),
  ) as Promise<Parsed<TourData>>;
}

// ---------- Seasonal rates & blocked dates ----------

const Range = z
  .object({ startDate: z.string(), endDate: z.string() })
  .transform((v, ctx) => {
    const start = parseDay(v.startDate);
    const end = parseDay(v.endDate);
    if (!start || !end) ctx.addIssue({ code: "custom", message: "Choose a start and end date" });
    else if (end <= start) ctx.addIssue({ code: "custom", message: "The end date must be after the start date" });
    return { startDate: start!, endDate: end! };
  });

export function parseRateForm(fd: FormData) {
  const range = Range.safeParse({ startDate: fd.get("startDate") ?? "", endDate: fd.get("endDate") ?? "" });
  const rest = z
    .object({ label: z.string().trim().max(60), pricePerNight: int(1, 100_000) })
    .safeParse({ label: fd.get("label") ?? "", pricePerNight: fd.get("pricePerNight") });
  if (!range.success) return { ok: false as const, error: range.error.issues[0]?.message ?? "Check the dates" };
  if (!rest.success) return { ok: false as const, error: "Enter a price per night" };
  return { ok: true as const, data: { ...range.data, ...rest.data } };
}

export function parseBlockForm(fd: FormData) {
  const range = Range.safeParse({ startDate: fd.get("startDate") ?? "", endDate: fd.get("endDate") ?? "" });
  const rest = z
    .object({ note: z.string().trim().max(120), rooms: int(1, 500) })
    .safeParse({ note: fd.get("note") ?? "", rooms: fd.get("rooms") });
  if (!range.success) return { ok: false as const, error: range.error.issues[0]?.message ?? "Check the dates" };
  if (!rest.success) return { ok: false as const, error: "Enter how many rooms to block" };
  return { ok: true as const, data: { ...range.data, ...rest.data } };
}
