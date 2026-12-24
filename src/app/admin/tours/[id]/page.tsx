import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { saveTour } from "@/actions/admin";
import { TourForm } from "@/components/forms/TourForm";
import { prisma } from "@/lib/db";
import { parseJsonArray } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Edit tour" };

export default async function AdminEditTour({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [tour, countries, hotels] = await Promise.all([
    prisma.itinerary.findUnique({ where: { id }, include: { days: { orderBy: { day: "asc" } } } }),
    prisma.country.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.listing.findMany({ select: { id: true, title: true, city: true, country: { select: { name: true } } }, orderBy: { title: "asc" } }),
  ]);
  if (!tour) notFound();

  return (
    <div className="max-w-3xl">
      <Link href="/admin/tours" className="text-sm underline">
        ← All tours
      </Link>
      <div className="mb-8 mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Edit tour</h1>
        <Link href={`/tours/${tour.slug}`} className="text-sm font-medium underline">
          View public page
        </Link>
      </div>
      <TourForm
        action={saveTour.bind(null, tour.id)}
        countries={countries}
        hotels={hotels.map((h) => ({ id: h.id, title: h.title, city: h.city, country: h.country.name }))}
        initial={{
          title: tour.title,
          countryId: tour.countryId,
          summary: tour.summary,
          description: tour.description,
          pricePerPerson: String(tour.pricePerPerson),
          maxGroupSize: String(tour.maxGroupSize),
          departures: parseJsonArray(tour.departures).join("\n"),
          images: parseJsonArray(tour.images).join("\n"),
          highlights: parseJsonArray(tour.highlights).join("\n"),
          included: parseJsonArray(tour.included).join("\n"),
          published: tour.published ? "on" : "",
        }}
        initialDays={tour.days.map((d) => ({ title: d.title, description: d.description, city: d.city, hotel: d.listingId ?? "" }))}
        submitLabel="Save tour"
      />
    </div>
  );
}
