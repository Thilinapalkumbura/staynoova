// Pure helpers, safe to import from client and server code.
// Booking dates are stored as UTC midnight and always handled as calendar days.

const DAY_MS = 86_400_000;

export const money = (n: number) => `$${n.toLocaleString("en-US")}`;

/** Parses "YYYY-MM-DD" into a UTC-midnight Date, or null. */
export function parseDay(value: unknown): Date | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const d = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value ? null : d;
}

export const toDay = (d: Date) => d.toISOString().slice(0, 10);

export const todayUTC = () => parseDay(new Date().toISOString().slice(0, 10))!;

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);

export const nightsBetween = (checkIn: Date, checkOut: Date) =>
  Math.round((checkOut.getTime() - checkIn.getTime()) / DAY_MS);

export const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export const fmtShortDate = (d: Date) =>
  d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function parseJsonArray(s: string): string[] {
  try {
    const v: unknown = JSON.parse(s);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export const stars = (n: number) => "★".repeat(Math.max(0, Math.min(5, n)));

export const bookingRef = (id: string) => id.slice(-8).toUpperCase();

export const slugify = (t: string) =>
  t
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
