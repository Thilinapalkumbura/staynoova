// Address search (geocoding) through OpenStreetMap Nominatim, plus distance helpers.
// Nominatim's usage policy: max 1 request/second, a descriptive User-Agent, cache results.
// For heavy production use, switch to a paid geocoder or a self-hosted Nominatim.

export type Place = { name: string; lat: number; lng: number };

const cache = new Map<string, { at: number; places: Place[] }>();
let lastCall = 0;

export async function geocode(query: string, limit = 5): Promise<Place[]> {
  const q = query.trim().slice(0, 120);
  if (q.length < 3) return [];
  const key = `${q.toLowerCase()}|${limit}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 24 * 3_600_000) return hit.places;

  // Stay under 1 request per second.
  const wait = lastCall + 1100 - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();

  const url = new URL(process.env.GEOCODER_URL ?? "https://nominatim.openstreetmap.org/search");
  url.searchParams.set("q", q);
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("limit", String(limit));
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": process.env.GEOCODER_USER_AGENT ?? "StaynoovaHotelBooking/1.0 (self-hosted booking site)", "Accept-Language": "en" },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const rows = (await res.json()) as { display_name: string; lat: string; lon: string }[];
    const places = rows.map((r) => ({ name: r.display_name, lat: Number(r.lat), lng: Number(r.lon) }));
    cache.set(key, { at: Date.now(), places });
    if (cache.size > 2000) cache.delete(cache.keys().next().value!);
    return places;
  } catch {
    return [];
  }
}

/** Great-circle distance in km. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
