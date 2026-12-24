import Link from "next/link";
import { priceFormatter } from "@/lib/currency-server";
import { parseJsonArray, plural, stars } from "@/lib/format";
import type { Rating } from "@/lib/listings";
import { FavoriteButton } from "./FavoriteButton";

export async function HotelCard({
  hotel,
  rating,
  saved,
  fromPrice,
  query = "",
  note,
}: {
  hotel: { id: string; title: string; city: string; stars: number; category: string; images: string; country: { name: string } };
  rating?: Rating;
  saved: boolean;
  fromPrice: number | null;
  /** Search params (dates, guests) to carry through to the hotel page. */
  query?: string;
  note?: string;
}) {
  const money = await priceFormatter();
  const image = parseJsonArray(hotel.images)[0];
  const href = `/hotels/${hotel.id}${query ? `?${query}` : ""}`;
  return (
    <div className="group relative">
      <Link href={href} className="block">
        <div className="aspect-[4/3] overflow-hidden rounded-xl bg-gray-100">
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
          )}
        </div>
        <div className="mt-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-amber-500" aria-label={`${hotel.stars} star hotel`}>
              {stars(hotel.stars)}
            </p>
            <h3 className="truncate font-semibold">{hotel.title}</h3>
            <p className="truncate text-sm text-gray-500">
              {hotel.city}, {hotel.country.name} · {hotel.category}
            </p>
          </div>
          {rating && rating.count > 0 ? (
            <span className="shrink-0 rounded-md bg-gray-900 px-1.5 py-0.5 text-xs font-semibold text-white">
              {rating.avg.toFixed(1)}
            </span>
          ) : (
            <span className="shrink-0 text-xs text-gray-500">New</span>
          )}
        </div>
        <p className="mt-1 text-sm">
          {fromPrice != null ? (
            <>
              from <span className="font-semibold">{money(fromPrice)}</span> / night
            </>
          ) : (
            <span className="text-gray-500">No rooms yet</span>
          )}
        </p>
        {note && <p className="mt-0.5 text-xs font-medium text-green-700">{note}</p>}
      </Link>
      <div className="absolute right-3 top-3">
        <FavoriteButton listingId={hotel.id} initialSaved={saved} />
      </div>
    </div>
  );
}

export async function TourCard({
  tour,
}: {
  tour: { slug: string; title: string; summary: string; pricePerPerson: number; images: string; country: { name: string }; _count: { days: number } };
}) {
  const money = await priceFormatter();
  const image = parseJsonArray(tour.images)[0];
  return (
    <Link href={`/tours/${tour.slug}`} className="group block overflow-hidden rounded-2xl border border-gray-200 hover:shadow-lg">
      <div className="relative aspect-[16/9] overflow-hidden bg-gray-100">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
        )}
        <span className="absolute left-3 top-3 rounded-full bg-white/95 px-3 py-1 text-xs font-semibold">
          {plural(tour._count.days, "day")} · {tour.country.name}
        </span>
      </div>
      <div className="p-4">
        <h3 className="font-semibold">{tour.title}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-gray-600">{tour.summary}</p>
        <p className="mt-3 text-sm">
          from <span className="text-lg font-semibold">{money(tour.pricePerPerson)}</span> / person
        </p>
      </div>
    </Link>
  );
}

export function CountryCard({
  country,
}: {
  country: { slug: string; name: string; image: string; _count: { hotels: number; itineraries: number } };
}) {
  return (
    <Link href={`/destinations/${country.slug}`} className="group relative block aspect-[4/3] overflow-hidden rounded-2xl bg-gray-200">
      {country.image && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={country.image} alt="" loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-105" />
      )}
      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
      <div className="absolute bottom-0 p-4 text-white">
        <h3 className="text-xl font-semibold">{country.name}</h3>
        <p className="text-sm text-white/85">
          {plural(country._count.hotels, "hotel")} · {plural(country._count.itineraries, "tour")}
        </p>
      </div>
    </Link>
  );
}
