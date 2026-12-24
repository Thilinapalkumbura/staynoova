import type { Metadata } from "next";
import Link from "next/link";
import { saveTour } from "@/actions/admin";
import { TourForm } from "@/components/forms/TourForm";
import { prisma } from "@/lib/db";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Create tour" };

export default async function AdminNewTour() {
  await requireAdmin();
  const [countries, hotels] = await Promise.all([
    prisma.country.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.listing.findMany({ select: { id: true, title: true, city: true, country: { select: { name: true } } }, orderBy: { title: "asc" } }),
  ]);
  return (
    <div className="max-w-3xl">
      <Link href="/admin/tours" className="text-sm underline">
        ← All tours
      </Link>
      <h1 className="mb-8 mt-3 text-2xl font-semibold">Create a tour</h1>
      <TourForm
        action={saveTour.bind(null, null)}
        countries={countries}
        hotels={hotels.map((h) => ({ id: h.id, title: h.title, city: h.city, country: h.country.name }))}
        initial={{ countryId: "", published: "on", maxGroupSize: "12", included: "Hotel nights with breakfast\nPrivate transfers" }}
        initialDays={[]}
        submitLabel="Create tour"
      />
    </div>
  );
}
