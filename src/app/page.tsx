import type { Metadata } from "next";
import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { CountryCard, HotelCard, TourCard } from "@/components/Cards";
import { SearchBar } from "@/components/SearchBar";
import { prisma } from "@/lib/db";
import { getFavoriteIds } from "@/lib/listings";
import { findHotels, parseSearch } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";
import { appUrl } from "@/lib/email";
import { siteJsonLd } from "@/lib/seo";

export const metadata: Metadata = { alternates: { canonical: "/" } };

export default async function Home() {
  const user = await getCurrentUser();
  const [countries, tours, topHotels, favorites] = await Promise.all([
    prisma.country.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { hotels: true, itineraries: { where: { published: true } } } } },
    }),
    prisma.itinerary.findMany({
      where: { published: true },
      orderBy: { createdAt: "desc" },
      take: 3,
      include: { country: { select: { name: true } }, _count: { select: { days: true } } },
    }),
    findHotels(parseSearch({ sort: "rating" })),
    getFavoriteIds(user?.id),
  ]);

  return (
    <>
      <JsonLd data={siteJsonLd(appUrl())} />
      <section className="relative -mx-4 overflow-hidden px-4 pb-14 pt-16 sm:-mx-6 sm:px-6">
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-rose-50 via-white to-amber-50" />
        <h1 className="max-w-2xl text-4xl font-bold tracking-tight sm:text-5xl">Hotels and tours, country by country.</h1>
        <p className="mt-3 max-w-xl text-lg text-gray-600">
          Find the right room anywhere you&apos;re going, or let us plan the whole trip with a ready-made itinerary.
        </p>
        <div className="mt-8">
          <SearchBar countries={countries} size="lg" />
        </div>
      </section>

      <Section title="Explore by country" href="/destinations" linkText="All destinations">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
          {countries.map((c) => (
            <CountryCard key={c.id} country={c} />
          ))}
        </div>
      </Section>

      {tours.length > 0 && (
        <Section title="Ready-made itineraries" href="/tours" linkText="All tours">
          <div className="grid gap-6 md:grid-cols-3">
            {tours.map((t) => (
              <TourCard key={t.id} tour={t} />
            ))}
          </div>
        </Section>
      )}

      <Section title="Top-rated hotels" href="/hotels?sort=rating" linkText="All hotels">
        <div className="grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {topHotels.slice(0, 8).map((r) => (
            <HotelCard key={r.hotel.id} hotel={r.hotel} rating={r.rating} fromPrice={r.fromPrice} saved={favorites.has(r.hotel.id)} />
          ))}
        </div>
      </Section>
    </>
  );
}

function Section({ title, href, linkText, children }: { title: string; href: string; linkText: string; children: React.ReactNode }) {
  return (
    <section className="mt-14">
      <div className="mb-5 flex items-end justify-between gap-4">
        <h2 className="text-2xl font-semibold">{title}</h2>
        <Link href={href} className="text-sm font-medium underline">
          {linkText}
        </Link>
      </div>
      {children}
    </section>
  );
}
