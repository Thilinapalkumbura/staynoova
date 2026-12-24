import type { Metadata } from "next";
import Link from "next/link";
import { deleteCountry, saveCountry } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { PageHeader } from "@/components/admin/ui";
import { CountryForm } from "@/components/forms/CountryForm";
import { prisma } from "@/lib/db";
import { plural } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Countries" };

export default async function AdminCountries() {
  await requireAdmin();
  const countries = await prisma.country.findMany({
    orderBy: { name: "asc" },
    include: { _count: { select: { hotels: true, itineraries: true } } },
  });

  return (
    <>
      <PageHeader title="Countries" sub="Hotels and tours are grouped by country. Each country gets its own page." />

      <div className="mb-8 rounded-2xl border border-dashed border-gray-300 p-5">
        <h2 className="mb-4 font-semibold">+ Add a country</h2>
        <CountryForm action={saveCountry.bind(null, null)} initial={{}} submitLabel="Add country" resetOnSuccess />
      </div>

      <ul className="space-y-3">
        {countries.map((c) => (
          <li key={c.id} className="rounded-2xl border border-gray-200">
            <details>
              <summary className="flex cursor-pointer list-none flex-wrap items-center gap-4 p-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.image ? <img src={c.image} alt="" className="h-14 w-20 rounded-lg bg-gray-100 object-cover" /> : <span className="h-14 w-20 rounded-lg bg-gray-100" />}
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-sm text-gray-500">
                    {plural(c._count.hotels, "hotel")} · {plural(c._count.itineraries, "tour")} ·{" "}
                    <Link href={`/destinations/${c.slug}`} className="underline">
                      /destinations/{c.slug}
                    </Link>
                  </p>
                </div>
                <span className="text-sm font-medium underline">Edit</span>
              </summary>
              <div className="border-t border-gray-100 p-4">
                <CountryForm
                  action={saveCountry.bind(null, c.id)}
                  initial={{ name: c.name, description: c.description, images: c.image }}
                  submitLabel="Save country"
                />
                <div className="mt-4 border-t border-gray-100 pt-4">
                  <ActionButton action={deleteCountry.bind(null, c.id)} label="Delete country" variant="danger" confirmText={`Delete ${c.name}?`} />
                </div>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </>
  );
}
