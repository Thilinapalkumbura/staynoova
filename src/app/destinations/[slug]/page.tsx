import type { Metadata } from "next";
import { openGraph } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { HotelCard, TourCard } from "@/components/Cards";
import { MapView } from "@/components/map";
import { SearchBar } from "@/components/SearchBar";
import { priceFormatter } from "@/lib/currency-server";
import { prisma } from "@/lib/db";
import { plural } from "@/lib/format";
import { getFavoriteIds } from "@/lib/listings";
import { findHotels, parseSearch } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const c = await prisma.country.findUnique({ where: { slug }, select: { name: true, description: true, image: true } });
  if (!c) return { title: "Destination not found" };
  return {
    title: `Hotels & tours in ${c.name}`,
    description: c.description.slice(0, 160),
    alternates: { canonical: `/destinations/${slug}` },
    openGraph: openGraph({ title: `Hotels & tours in ${c.name}`, description: c.description, images: c.image ? [c.image] : [] }),
  };
}

export default async function CountryPage({ params }: Props) {
  const { slug } = await params;
  const country = await prisma.country.findUnique({ where: { slug } });
  if (!country) notFound();

  const user = await getCurrentUser();
  const money = await priceFormatter();
  const [hotels, tours, favorites, countries] = await Promise.all([
    findHotels(parseSearch({ country: slug, sort: "rating" })),
    prisma.itinerary.findMany({
      where: { countryId: country.id, published: true },
      include: { country: { select: { name: true } }, _count: { select: { days: true } } },
      orderBy: { createdAt: "desc" },
    }),
    getFavoriteIds(user?.id),
    prisma.country.findMany({ select: { slug: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const cities = [...new Set(hotels.map((h) => h.hotel.city))].sort();

  return (
    <>
      <section className="relative -mx-4 mt-0 h-72 overflow-hidden sm:-mx-6 sm:h-96">
        {country.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={country.image} alt="" className="h-full w-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/10" />
        <div className="absolute bottom-0 mx-auto w-full max-w-7xl px-4 pb-8 text-white sm:px-6">
          <Link href="/destinations" className="text-sm text-white/80 hover:underline">
            ← All destinations
          </Link>
          <h1 className="mt-2 text-4xl font-bold sm:text-5xl">{country.name}</h1>
          <p className="mt-2 max-w-2xl text-white/90">{country.description}</p>
        </div>
      </section>

      <div className="mt-8">
        <SearchBar country={slug} countries={countries} />
      </div>

      {cities.length > 0 && (
        <div className="mt-6 flex flex-wrap gap-2">
          <span className="py-1.5 text-sm font-medium">Cities:</span>
          {cities.map((c) => (
            <Link
              key={c}
              href={`/hotels?country=${slug}&q=${encodeURIComponent(c)}`}
              className="rounded-full border border-gray-300 px-3 py-1.5 text-sm hover:border-gray-900"
            >
              {c}
            </Link>
          ))}
        </div>
      )}

      {tours.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-5 text-2xl font-semibold">Tours in {country.name}</h2>
          <div className="grid gap-6 md:grid-cols-3">
            {tours.map((t) => (
              <TourCard key={t.id} tour={t} />
            ))}
          </div>
        </section>
      )}

      <section className="mt-12">
        <div className="mb-5 flex items-end justify-between">
          <h2 className="text-2xl font-semibold">Hotels in {country.name}</h2>
          <span className="text-sm text-gray-600">{plural(hotels.length, "hotel")}</span>
        </div>
        {hotels.some((r) => r.hotel.latitude !== null) && (
          <div className="mb-8">
            <MapView
              className="h-96"
              markers={hotels
                .filter((r) => r.hotel.latitude !== null && r.hotel.longitude !== null)
                .map((r) => ({
                  id: r.hotel.id,
                  lat: r.hotel.latitude!,
                  lng: r.hotel.longitude!,
                  label: r.fromPrice ? money(r.fromPrice) : "🏨",
                  title: r.hotel.title,
                  subtitle: r.hotel.city,
                  href: `/hotels/${r.hotel.id}`,
                }))}
            />
          </div>
        )}
        {hotels.length === 0 ? (
          <p className="text-gray-600">No hotels listed in {country.name} yet.</p>
        ) : (
          <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
            {hotels.map((r) => (
              <HotelCard key={r.hotel.id} hotel={r.hotel} rating={r.rating} fromPrice={r.fromPrice} saved={favorites.has(r.hotel.id)} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}
