import type { Metadata } from "next";
import Link from "next/link";
import { TourCard } from "@/components/Cards";
import { prisma } from "@/lib/db";
import { plural } from "@/lib/format";

export const metadata: Metadata = {
  title: "Tours & itineraries",
  description: "Ready-made, day-by-day tours with a hotel booked for every night. Send a request with your dates and group size.",
  alternates: { canonical: "/tours" },
};

export default async function ToursPage({ searchParams }: { searchParams: Promise<{ country?: string }> }) {
  const { country } = await searchParams;
  const [tours, countries] = await Promise.all([
    prisma.itinerary.findMany({
      where: { published: true, ...(country ? { country: { slug: country } } : {}) },
      include: { country: { select: { name: true } }, _count: { select: { days: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.country.findMany({
      where: { itineraries: { some: { published: true } } },
      select: { slug: true, name: true },
      orderBy: { name: "asc" },
    }),
  ]);

  const pill = (active: boolean) =>
    `rounded-full px-4 py-2 text-sm font-medium ${active ? "bg-gray-900 text-white" : "border border-gray-300 hover:border-gray-900"}`;

  return (
    <div className="pt-8">
      <h1 className="text-3xl font-semibold">Tours & itineraries</h1>
      <p className="mt-1 text-gray-600">Day-by-day trips with hand-picked hotels. Send a request and we&apos;ll confirm.</p>
      <div className="mt-6 flex flex-wrap gap-2">
        <Link href="/tours" className={pill(!country)}>
          All countries
        </Link>
        {countries.map((c) => (
          <Link key={c.slug} href={`/tours?country=${c.slug}`} className={pill(country === c.slug)}>
            {c.name}
          </Link>
        ))}
      </div>
      <p className="mt-6 text-sm text-gray-600">{plural(tours.length, "tour")}</p>
      <div className="mt-3 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {tours.map((t) => (
          <TourCard key={t.id} tour={t} />
        ))}
      </div>
    </div>
  );
}
