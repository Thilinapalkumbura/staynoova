import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import Link from "next/link";
import { HotelCard } from "@/components/Cards";
import { prisma } from "@/lib/db";
import { fromPrice, getRatings } from "@/lib/listings";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Saved", robots: NOINDEX };

export default async function SavedPage() {
  const user = await requireUser("/saved");
  const favorites = await prisma.favorite.findMany({
    where: { userId: user.id },
    include: { listing: { include: { rooms: { select: { pricePerNight: true } }, country: { select: { name: true } } } } },
  });
  const hotels = favorites.map((f) => f.listing);
  const ratings = await getRatings(hotels.map((h) => h.id));

  return (
    <div className="pt-8">
      <h1 className="text-3xl font-semibold">Saved hotels</h1>
      {hotels.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-gray-200 p-8">
          <p className="text-lg font-semibold">Nothing saved yet</p>
          <p className="mt-1 text-gray-600">Tap the heart on any hotel to save it here.</p>
          <Link href="/hotels" className="mt-4 inline-block rounded-lg bg-gray-900 px-5 py-3 font-semibold text-white">
            Explore hotels
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {hotels.map((h) => (
            <HotelCard key={h.id} hotel={h} rating={ratings.get(h.id)} fromPrice={fromPrice(h.rooms)} saved />
          ))}
        </div>
      )}
    </div>
  );
}
