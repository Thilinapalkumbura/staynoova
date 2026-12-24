import type { Metadata } from "next";
import Link from "next/link";
import { BookingTable } from "@/components/BookingTable";
import { prisma } from "@/lib/db";
import { money, parseJsonArray, plural, stars, todayUTC } from "@/lib/format";
import { fromPrice, getRatings } from "@/lib/listings";
import { expireStaleRequests } from "@/lib/housekeeping";
import { COMMISSION_PERCENT, netOf } from "@/lib/commission";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Host dashboard" };

export default async function HostDashboard() {
  const user = await requireUser("/host");
  const today = todayUTC();
  await expireStaleRequests();

  // Hotels the user works at as hotel staff: they handle bookings there, but don't manage the hotel.
  const staffOf = await prisma.hotelStaff.findMany({
    where: { userId: user.id },
    include: { listing: { select: { id: true, title: true, city: true, images: true, country: { select: { name: true } } } } },
    orderBy: { createdAt: "asc" },
  });
  const staffHotelIds = staffOf.map((s) => s.listingId);

  const [hotels, bookings] = await Promise.all([
    prisma.listing.findMany({
      where: { hostId: user.id },
      include: { rooms: true, country: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.booking.findMany({
      where: { OR: [{ listing: { hostId: user.id } }, { listingId: { in: staffHotelIds } }] },
      include: {
        listing: { select: { id: true, title: true } },
        room: { select: { name: true } },
        user: { select: { name: true, email: true } },
      },
      orderBy: { checkIn: "asc" },
    }),
  ]);
  const ratings = await getRatings(hotels.map((h) => h.id));

  const pending = bookings.filter((b) => b.status === "pending" && b.checkIn >= today);
  const upcoming = bookings.filter((b) => b.status === "confirmed" && b.checkOut > today);
  const history = bookings.filter((b) => !pending.includes(b) && !upcoming.includes(b)).reverse();
  // Money figures only count the user's own hotels (hotel staff don't see the owner's payouts).
  const own = new Set(hotels.map((h) => h.id));
  const earned = bookings
    .filter((b) => own.has(b.listing.id) && b.status === "confirmed" && b.checkOut <= today)
    .reduce((s, b) => s + b.totalPrice, 0);
  const expected = upcoming.filter((b) => own.has(b.listing.id)).reduce((s, b) => s + b.totalPrice, 0);

  return (
    <div className="pt-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold">Host dashboard</h1>
          <p className="text-gray-600">Manage your hotels, rooms and booking requests.</p>
        </div>
        <Link href="/host/hotels/new" className="rounded-lg bg-gray-900 px-5 py-3 font-semibold text-white hover:bg-black">
          + Add a hotel
        </Link>
      </div>

      {hotels.length === 0 && staffOf.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-gray-200 p-8">
          <p className="text-lg font-semibold">List your hotel on Staynoova</p>
          <p className="mt-1 text-gray-600">Add your hotel and its room types, then accept booking requests from guests.</p>
          <Link href="/host/hotels/new" className="mt-4 inline-block rounded-lg bg-rose-600 px-5 py-3 font-semibold text-white">
            Add your first hotel
          </Link>
        </div>
      ) : (
        <>
          <dl className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Requests to answer" value={String(pending.length)} highlight={pending.length > 0} />
            <Stat label="Upcoming stays" value={String(upcoming.length)} />
            {hotels.length > 0 && <Stat label={`Your payout (after ${COMMISSION_PERCENT}% fee)`} value={money(netOf(earned))} />}
            {hotels.length > 0 && <Stat label="Upcoming revenue" value={money(expected)} />}
          </dl>

          <section className="mt-12">
            <h2 className="mb-4 text-xl font-semibold">Booking requests</h2>
            <BookingTable rows={pending} today={today} />
          </section>

          <section className="mt-12">
            <h2 className="mb-4 text-xl font-semibold">Upcoming confirmed stays</h2>
            <BookingTable rows={upcoming} today={today} />
          </section>

          {staffOf.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-1 text-xl font-semibold">Hotels you work at</h2>
              <p className="mb-4 text-sm text-gray-600">You handle booking requests and guest messages for these hotels.</p>
              <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200">
                {staffOf.map(({ listing: h }) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-4 p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={parseJsonArray(h.images)[0]} alt="" className="h-16 w-16 rounded-lg bg-gray-100 object-cover" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/hotels/${h.id}`} className="block truncate font-semibold hover:underline">
                        {h.title}
                      </Link>
                      <p className="text-sm text-gray-500">
                        {h.city}, {h.country.name} · hotel staff
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {hotels.length > 0 && (
            <section className="mt-12">
            <h2 className="mb-4 text-xl font-semibold">Your hotels</h2>
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200">
              {hotels.map((h) => {
                const r = ratings.get(h.id);
                const price = fromPrice(h.rooms);
                return (
                  <li key={h.id} className="flex flex-wrap items-center gap-4 p-4">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={parseJsonArray(h.images)[0]} alt="" className="h-16 w-16 rounded-lg bg-gray-100 object-cover" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/hotels/${h.id}`} className="block truncate font-semibold hover:underline">
                        {h.title} <span className="text-sm text-amber-500">{stars(h.stars)}</span>
                      </Link>
                      <p className="text-sm text-gray-500">
                        {h.city}, {h.country.name} · {plural(h.rooms.length, "room type")} ·{" "}
                        {price ? `from ${money(price)}` : "no rooms yet"} · {r ? `★ ${r.avg.toFixed(1)} (${r.count})` : "no reviews"}
                      </p>
                    </div>
                    <Link href={`/host/hotels/${h.id}`} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50">
                      Manage hotel & rooms
                    </Link>
                  </li>
                );
              })}
            </ul>
            </section>
          )}

          {history.length > 0 && (
            <section className="mt-12">
              <h2 className="mb-4 text-xl font-semibold">Past, cancelled & declined</h2>
              <BookingTable rows={history} today={today} actions={false} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div className={`rounded-2xl border p-5 ${highlight ? "border-amber-300 bg-amber-50" : "border-gray-200"}`}>
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold">{value}</dd>
    </div>
  );
}
