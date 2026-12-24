import type { Metadata } from "next";
import { CountryCard } from "@/components/Cards";
import { prisma } from "@/lib/db";

export const metadata: Metadata = {
  title: "Destinations",
  description: "Browse hotels and day-by-day tours country by country.",
  alternates: { canonical: "/destinations" },
};

export default async function DestinationsPage() {
  const countries = await prisma.country.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { hotels: true, itineraries: { where: { published: true } } } } },
  });
  return (
    <div className="pt-8">
      <h1 className="text-3xl font-semibold">Destinations</h1>
      <p className="mt-1 text-gray-600">Choose a country to see its hotels and tours.</p>
      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-3">
        {countries.map((c) => (
          <CountryCard key={c.id} country={c} />
        ))}
      </div>
    </div>
  );
}
