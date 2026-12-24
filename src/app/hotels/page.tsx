import type { Metadata } from "next";
import Link from "next/link";
import { HotelCard } from "@/components/Cards";
import { inputClass } from "@/components/Field";
import { MapView } from "@/components/map";
import { SearchBar } from "@/components/SearchBar";
import { AMENITIES, CATEGORIES, CATEGORY_ICONS } from "@/lib/constants";
import { priceFormatter } from "@/lib/currency-server";
import { prisma } from "@/lib/db";
import { fmtShortDate, plural, toDay } from "@/lib/format";
import { distanceKm, geocode } from "@/lib/geo";
import { getFavoriteIds } from "@/lib/listings";
import { buildQuery, findHotels, parseSearch, SORTS, tripQuery, type RawParams } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";

// Search filters only narrow this page, so every /hotels?… URL points search engines at /hotels.
export const metadata: Metadata = {
  title: "Hotels",
  description: "Search hotels by destination, dates, guests, stars, price and facilities, and request a room in a few clicks.",
  alternates: { canonical: "/hotels" },
};

export default async function HotelsPage({ searchParams }: { searchParams: Promise<RawParams> }) {
  const sp = await searchParams;
  const search = parseSearch(sp);
  const money = await priceFormatter();
  const user = await getCurrentUser();
  const [found, favorites, countries] = await Promise.all([
    findHotels(search),
    getFavoriteIds(user?.id),
    prisma.country.findMany({ select: { slug: true, name: true }, orderBy: { name: "asc" } }),
  ]);

  // No hotel or city matches the text? Treat it as a place ("Galle Fort", "Shibuya") and show hotels nearby.
  const NEAR_KM = 50;
  let results: (Awaited<ReturnType<typeof findHotels>>[number] & { km?: number })[] = found;
  let nearPlace: string | null = null;
  if (found.length === 0 && search.q.length >= 3) {
    const [place] = await geocode(search.q, 1);
    if (place) {
      nearPlace = place.name.split(",").slice(0, 2).join(",");
      results = (await findHotels({ ...search, q: "" }))
        .filter((r) => r.hotel.latitude !== null && r.hotel.longitude !== null)
        .map((r) => ({ ...r, km: distanceKm(place, { lat: r.hotel.latitude!, lng: r.hotel.longitude! }) }))
        .filter((r) => r.km <= NEAR_KM)
        .sort((a, b) => a.km - b.km);
    }
  }

  const trip = tripQuery(search);
  const countryName = countries.find((c) => c.slug === search.country)?.name;
  const activeFilters =
    (search.minPrice ? 1 : 0) + (search.maxPrice ? 1 : 0) + (search.stars ? 1 : 0) + search.amenities.length;
  const keep = (["q", "country", "category", "guests"] as const).filter((k) => search[k]);
  const showMap = sp.view === "map";
  const markers = results
    .filter((r) => r.hotel.latitude !== null && r.hotel.longitude !== null)
    .map((r) => ({
      id: r.hotel.id,
      lat: r.hotel.latitude!,
      lng: r.hotel.longitude!,
      label: r.fromPrice ? money(r.fromPrice) : "🏨",
      title: r.hotel.title,
      subtitle: `${r.hotel.city}, ${r.hotel.country.name}`,
      href: `/hotels/${r.hotel.id}${trip ? `?${trip}` : ""}`,
    }));
  const grid = showMap
    ? "mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2"
    : "mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";

  return (
    <div className="pt-6">
      <SearchBar
        q={search.q}
        country={search.country}
        checkIn={search.checkIn}
        checkOut={search.checkOut}
        guests={search.guests}
        countries={countries}
      />

      <nav className="mt-6 flex gap-6 overflow-x-auto border-b border-gray-100 pb-1" aria-label="Hotel types">
        <TypeLink sp={sp} value="" active={!search.category} icon="🏨" label="All" />
        {CATEGORIES.map((c) => (
          <TypeLink key={c} sp={sp} value={c} active={search.category === c} icon={CATEGORY_ICONS[c]} label={c} />
        ))}
      </nav>

      <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
        <div className="py-1">
          <h1 className="text-xl font-semibold">
            {countryName ?? (search.q ? `“${search.q}”` : "All hotels")}
            {countryName && search.q && <> · “{search.q}”</>}
          </h1>
          <p className="text-sm text-gray-600">
            {plural(results.length, "hotel")}
            {nearPlace && <> within {NEAR_KM} km of {nearPlace}</>}
            {search.checkIn && search.checkOut && (
              <> available {fmtShortDate(search.checkIn)} – {fmtShortDate(search.checkOut)}</>
            )}
            {search.guests && <> for {plural(search.guests, "guest")}</>}
          </p>
        </div>
        <div className="flex items-start gap-2">
        <Link
          href={`/hotels?${buildQuery(sp, { view: showMap ? "" : "map" })}`}
          className="rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium hover:border-gray-900"
        >
          {showMap ? "☰ List" : "🗺 Map"}
        </Link>
        <details className="relative">
          <summary className="cursor-pointer list-none rounded-xl border border-gray-300 px-4 py-2 text-sm font-medium hover:border-gray-900">
            Filters{activeFilters > 0 && ` (${activeFilters})`} · {SORTS[search.sort]}
          </summary>
          <form action="/hotels" className="absolute right-0 z-20 mt-2 w-[min(90vw,26rem)] space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-xl">
            {keep.map((k) => (
              <input key={k} type="hidden" name={k} value={String(search[k])} />
            ))}
            {showMap && <input type="hidden" name="view" value="map" />}
            {search.checkIn && search.checkOut && (
              <>
                <input type="hidden" name="checkIn" value={toDay(search.checkIn)} />
                <input type="hidden" name="checkOut" value={toDay(search.checkOut)} />
              </>
            )}
            <div>
              <p className="mb-2 text-sm font-semibold">Room price per night</p>
              <div className="flex items-center gap-2">
                <input type="number" name="minPrice" min={1} placeholder="Min $" defaultValue={search.minPrice ?? ""} className={inputClass} />
                <span>–</span>
                <input type="number" name="maxPrice" min={1} placeholder="Max $" defaultValue={search.maxPrice ?? ""} className={inputClass} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-semibold">
                Stars
                <select name="stars" defaultValue={search.stars ?? ""} className={`${inputClass} mt-2 font-normal`}>
                  <option value="">Any</option>
                  {[3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}+ stars
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-sm font-semibold">
                Sort by
                <select name="sort" defaultValue={search.sort} className={`${inputClass} mt-2 font-normal`}>
                  {Object.entries(SORTS).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Facilities</legend>
              <div className="grid grid-cols-2 gap-1.5 text-sm">
                {AMENITIES.map((a) => (
                  <label key={a} className="flex items-center gap-2">
                    <input type="checkbox" name="amenities" value={a} defaultChecked={search.amenities.includes(a)} className="accent-rose-600" />
                    {a}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex items-center justify-between border-t border-gray-100 pt-4">
              <Link href={`/hotels?${buildQuery(sp, { minPrice: "", maxPrice: "", stars: "", amenities: [], sort: "" })}`} className="text-sm font-medium underline">
                Clear filters
              </Link>
              <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2.5 text-sm font-semibold text-white">
                Show hotels
              </button>
            </div>
          </form>
        </details>
        </div>
      </div>

      {results.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-lg font-semibold">No hotels match your search</p>
          <p className="mt-1 text-gray-600">Try other dates, fewer filters or a different destination.</p>
          <Link href="/hotels" className="mt-4 inline-block rounded-lg border border-gray-900 px-4 py-2 font-medium">
            See all hotels
          </Link>
        </div>
      ) : (
        <div className={showMap ? "lg:grid lg:grid-cols-[1fr_minmax(0,1fr)] lg:gap-8" : undefined}>
        {showMap && (
          <div className="mt-6 lg:order-2">
            <div className="lg:sticky lg:top-24">
              <MapView markers={markers} className="h-80 lg:h-[calc(100vh-8rem)]" />
            </div>
          </div>
        )}
        <div className={grid}>
          {results.map((r) => (
            <HotelCard
              key={r.hotel.id}
              hotel={r.hotel}
              rating={r.rating}
              fromPrice={r.fromPrice}
              saved={favorites.has(r.hotel.id)}
              query={trip}
              note={
                r.km !== undefined
                  ? `${r.km < 1 ? "<1" : r.km.toFixed(1)} km from ${search.q}`
                  : r.roomsLeft !== null && r.roomsLeft <= 3
                    ? `Only ${plural(r.roomsLeft, "room")} left`
                    : undefined
              }
            />
          ))}
        </div>
        </div>
      )}
    </div>
  );
}

function TypeLink({ sp, value, active, icon, label }: { sp: RawParams; value: string; active: boolean; icon: string; label: string }) {
  const qs = buildQuery(sp, { category: value });
  return (
    <Link
      href={qs ? `/hotels?${qs}` : "/hotels"}
      aria-current={active ? "page" : undefined}
      className={`flex shrink-0 flex-col items-center gap-1 border-b-2 pb-2 text-xs font-medium transition ${
        active ? "border-gray-900 text-gray-900" : "border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-900"
      }`}
    >
      <span className="text-2xl" aria-hidden>
        {icon}
      </span>
      {label}
    </Link>
  );
}
