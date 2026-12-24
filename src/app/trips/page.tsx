import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import Link from "next/link";
import { cancelBooking } from "@/actions/bookings";
import { cancelTour } from "@/actions/tours";
import { ActionButton } from "@/components/ActionButton";
import { displayStatus, StatusBadge } from "@/components/StatusBadge";
import { prisma } from "@/lib/db";
import { addDays, fmtDate, money, parseJsonArray, plural, todayUTC } from "@/lib/format";
import { guestCanCancel } from "@/lib/policies";
import { expireStaleRequests } from "@/lib/housekeeping";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "My trips", robots: NOINDEX };

export default async function TripsPage({ searchParams }: { searchParams: Promise<{ tour?: string }> }) {
  const user = await requireUser("/trips");
  const { tour: tourFlash } = await searchParams;
  const today = todayUTC();
  await expireStaleRequests();

  const [bookings, tours, reviewed] = await Promise.all([
    prisma.booking.findMany({
      where: { userId: user.id },
      include: {
        room: { select: { name: true } },
        listing: {
          select: { id: true, title: true, city: true, images: true, cancellationPolicy: true, country: { select: { name: true } } },
        },
      },
      orderBy: { checkIn: "asc" },
    }),
    prisma.tourBooking.findMany({
      where: { userId: user.id },
      include: { itinerary: { select: { slug: true, title: true, images: true, _count: { select: { days: true } } } } },
      orderBy: { startDate: "asc" },
    }),
    prisma.review.findMany({ where: { userId: user.id }, select: { listingId: true } }),
  ]);
  const reviewedIds = new Set(reviewed.map((r) => r.listingId));

  const active = (s: string) => s === "pending" || s === "confirmed";
  const upcoming = bookings.filter((b) => active(b.status) && b.checkOut > today);
  const past = bookings.filter((b) => b.status === "confirmed" && b.checkOut <= today).reverse();
  const closed = bookings.filter((b) => !active(b.status)).reverse();

  return (
    <div className="pt-8">
      <h1 className="text-3xl font-semibold">My trips</h1>

      {tourFlash === "requested" && (
        <p className="mt-4 rounded-2xl bg-green-50 p-4 text-green-900">
          ✓ Tour request sent! We&apos;ll confirm availability with you soon.
        </p>
      )}

      {bookings.length === 0 && tours.length === 0 && (
        <div className="mt-8 rounded-2xl border border-gray-200 p-8">
          <p className="text-lg font-semibold">No trips yet</p>
          <p className="mt-1 text-gray-600">Find a hotel or a ready-made tour to get started.</p>
          <div className="mt-4 flex gap-3">
            <Link href="/hotels" className="rounded-lg bg-gray-900 px-5 py-3 font-semibold text-white">
              Find hotels
            </Link>
            <Link href="/tours" className="rounded-lg border border-gray-900 px-5 py-3 font-semibold">
              Browse tours
            </Link>
          </div>
        </div>
      )}

      {tours.length > 0 && (
        <section id="tours" className="mt-10 scroll-mt-24">
          <h2 className="mb-4 text-xl font-semibold">Tours</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {tours.map((t) => {
              const end = addDays(t.startDate, t.itinerary._count.days);
              const status = displayStatus(t.status, end, today);
              return (
                <li key={t.id} className="flex gap-4 rounded-2xl border border-gray-200 p-3">
                  <Link href={`/tours/${t.itinerary.slug}`} className="shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={parseJsonArray(t.itinerary.images)[0]} alt="" className="h-28 w-28 rounded-xl bg-gray-100 object-cover" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <Link href={`/tours/${t.itinerary.slug}`} className="font-semibold hover:underline">
                        {t.itinerary.title}
                      </Link>
                      <StatusBadge status={status} long />
                    </div>
                    <p className="mt-1 text-sm">Starts {fmtDate(t.startDate)}</p>
                    <p className="text-sm text-gray-500">
                      {plural(t.travelers, "traveler")} · {money(t.totalPrice)}
                    </p>
                    {active(t.status) && t.startDate > today && (
                      <div className="mt-2">
                        <ActionButton action={cancelTour.bind(null, t.id)} label="Cancel request" confirmText="Cancel this tour request?" />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <HotelSection title="Upcoming hotel stays" items={upcoming} today={today}>
        {(b) =>
          b.checkIn < today ? (
            <span className="text-sm font-medium text-green-700">Currently staying</span>
          ) : guestCanCancel(b.listing.cancellationPolicy, b, today) ? (
            <ActionButton action={cancelBooking.bind(null, b.id)} label={b.status === "pending" ? "Withdraw request" : "Cancel booking"} confirmText="Cancel this booking?" />
          ) : (
            <Link href={`/trips/${b.id}#messages`} className="text-sm underline">
              Message the hotel
            </Link>
          )
        }
      </HotelSection>

      <HotelSection title="Past stays" items={past} today={today}>
        {(b) =>
          reviewedIds.has(b.listing.id) ? (
            <span className="text-sm text-gray-500">Reviewed</span>
          ) : (
            <Link href={`/hotels/${b.listing.id}#reviews`} className="text-sm font-semibold underline">
              Leave a review
            </Link>
          )
        }
      </HotelSection>

      <HotelSection title="Cancelled, declined & expired" items={closed} today={today}>
        {() => null}
      </HotelSection>
    </div>
  );
}

type Trip = {
  id: string;
  status: string;
  checkIn: Date;
  checkOut: Date;
  rooms: number;
  guests: number;
  totalPrice: number;
  room: { name: string };
  listing: { id: string; title: string; city: string; images: string; cancellationPolicy: string; country: { name: string } };
};

function HotelSection({
  title,
  items,
  today,
  children,
}: {
  title: string;
  items: Trip[];
  today: Date;
  children: (b: Trip) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section className="mt-10">
      <h2 className="mb-4 text-xl font-semibold">{title}</h2>
      <ul className="grid gap-4 md:grid-cols-2">
        {items.map((b) => (
          <li key={b.id} className="flex gap-4 rounded-2xl border border-gray-200 p-3">
            <Link href={`/trips/${b.id}`} className="shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={parseJsonArray(b.listing.images)[0]} alt="" className="h-28 w-28 rounded-xl bg-gray-100 object-cover" />
            </Link>
            <div className="flex min-w-0 flex-1 flex-col justify-between">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Link href={`/trips/${b.id}`} className="block truncate font-semibold hover:underline">
                    {b.listing.title}
                  </Link>
                  <StatusBadge status={displayStatus(b.status, b.checkOut, today)} long />
                </div>
                <p className="truncate text-sm text-gray-500">
                  {b.listing.city}, {b.listing.country.name} · {b.rooms > 1 ? `${b.rooms} × ` : ""}
                  {b.room.name}
                </p>
                <p className="mt-1 text-sm">
                  {fmtDate(b.checkIn)} – {fmtDate(b.checkOut)}
                </p>
                <p className="text-sm text-gray-500">
                  {plural(b.guests, "guest")} · {money(b.totalPrice)}
                </p>
              </div>
              <div className="mt-2">{children(b)}</div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
