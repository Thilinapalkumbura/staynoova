import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, SearchBox, Table } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { money, parseJsonArray, plural, stars, todayUTC } from "@/lib/format";
import { fromPrice, getRatings } from "@/lib/listings";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Hotels" };

export default async function AdminHotels({ searchParams }: { searchParams: Promise<{ q?: string; country?: string }> }) {
  await requireAdmin();
  const { q = "", country = "" } = await searchParams;
  const term = q.trim();

  const [hotels, countries] = await Promise.all([
    prisma.listing.findMany({
      where: {
        ...(country ? { country: { slug: country } } : {}),
        ...(term
          ? { OR: [{ title: { contains: term, mode: "insensitive" } }, { city: { contains: term, mode: "insensitive" } }, { host: { name: { contains: term, mode: "insensitive" } } }] }
          : {}),
      },
      include: {
        host: { select: { name: true, email: true } },
        country: { select: { name: true } },
        rooms: { select: { pricePerNight: true, quantity: true } },
        _count: { select: { bookings: { where: { status: { in: ["pending", "confirmed"] }, checkOut: { gt: todayUTC() } } } } },
      },
      orderBy: [{ country: { name: "asc" } }, { city: "asc" }],
    }),
    prisma.country.findMany({ select: { slug: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const ratings = await getRatings(hotels.map((h) => h.id));

  return (
    <>
      <PageHeader
        title="Hotels & rooms"
        sub={`${plural(hotels.length, "hotel")} shown`}
        action={
          <Link href="/admin/hotels/new" className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-black">
            + Add hotel
          </Link>
        }
      />
      <SearchBox placeholder="Search hotel, city or host" defaultValue={term}>
        <select name="country" defaultValue={country} className="rounded-lg border border-gray-300 px-3 py-2 text-sm">
          <option value="">All countries</option>
          {countries.map((c) => (
            <option key={c.slug} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
      </SearchBox>

      <Table head={["Hotel", "Location", "Host", "Rooms", "From", "Rating", "Upcoming", ""]} empty={hotels.length === 0}>
        {hotels.map((h) => {
          const r = ratings.get(h.id);
          const price = fromPrice(h.rooms);
          const totalRooms = h.rooms.reduce((s, x) => s + x.quantity, 0);
          return (
            <tr key={h.id}>
              <td className="px-4 py-3">
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={parseJsonArray(h.images)[0]} alt="" className="h-12 w-12 shrink-0 rounded-lg bg-gray-100 object-cover" />
                  <div className="min-w-0">
                    <Link href={`/hotels/${h.id}`} className="block max-w-[220px] truncate font-medium hover:underline">
                      {h.title}
                    </Link>
                    <p className="text-xs text-amber-500">
                      {stars(h.stars)} <span className="text-gray-500">{h.category}</span>
                    </p>
                  </div>
                </div>
              </td>
              <td className="px-4 py-3">
                {h.city}
                <p className="text-xs text-gray-500">{h.country.name}</p>
              </td>
              <td className="px-4 py-3">
                {h.host.name}
                <p className="text-xs text-gray-500">{h.host.email}</p>
              </td>
              <td className="px-4 py-3">
                {plural(h.rooms.length, "type")}
                <p className="text-xs text-gray-500">{totalRooms} rooms</p>
              </td>
              <td className="px-4 py-3">{price ? money(price) : <span className="text-amber-700">No rooms</span>}</td>
              <td className="px-4 py-3">{r ? `★ ${r.avg.toFixed(1)} (${r.count})` : "—"}</td>
              <td className="px-4 py-3">{h._count.bookings}</td>
              <td className="px-4 py-3 text-right">
                <Link href={`/admin/hotels/${h.id}`} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50">
                  Edit
                </Link>
              </td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}
