import Link from "next/link";
import { PageHeader, Stat } from "@/components/admin/ui";
import { BookingTable } from "@/components/BookingTable";
import { prisma } from "@/lib/db";
import { money, todayUTC } from "@/lib/format";
import { expireStaleRequests } from "@/lib/housekeeping";
import { requireTeam } from "@/lib/session";

export default async function AdminOverview() {
  const me = await requireTeam();
  const isAdmin = me.role === "admin";
  const today = todayUTC();
  await expireStaleRequests();
  const [countries, hotels, rooms, tours, users, pendingHotel, pendingTours, upcoming, revenue, tourRevenue, latest] =
    await Promise.all([
      prisma.country.count(),
      prisma.listing.count(),
      prisma.room.count(),
      prisma.itinerary.count(),
      prisma.user.count(),
      prisma.booking.count({ where: { status: "pending", checkIn: { gte: today } } }),
      prisma.tourBooking.count({ where: { status: "pending" } }),
      prisma.booking.count({ where: { status: "confirmed", checkOut: { gt: today } } }),
      prisma.booking.aggregate({ where: { status: "confirmed" }, _sum: { totalPrice: true } }),
      prisma.tourBooking.aggregate({ where: { status: "confirmed" }, _sum: { totalPrice: true } }),
      prisma.booking.findMany({
        take: 8,
        orderBy: { createdAt: "desc" },
        include: {
          user: { select: { name: true, email: true } },
          room: { select: { name: true } },
          listing: { select: { id: true, title: true } },
        },
      }),
    ]);

  return (
    <>
      <PageHeader title="Overview" sub={isAdmin ? "Everything happening on Staynoova at a glance." : "Requests and stays that need the team's attention."} />

      {(pendingHotel > 0 || pendingTours > 0) && (
        <div className="mb-6 flex flex-wrap gap-3">
          {pendingHotel > 0 && (
            <Link href="/admin/bookings?status=pending" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-medium text-amber-900 hover:bg-amber-200">
              {pendingHotel} hotel booking request{pendingHotel > 1 ? "s" : ""} waiting →
            </Link>
          )}
          {pendingTours > 0 && (
            <Link href="/admin/tour-requests?status=pending" className="rounded-xl bg-amber-100 px-4 py-3 text-sm font-medium text-amber-900 hover:bg-amber-200">
              {pendingTours} tour request{pendingTours > 1 ? "s" : ""} waiting →
            </Link>
          )}
        </div>
      )}

      <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {isAdmin && (
          <>
            <Stat label="Countries" value={String(countries)} href="/admin/countries" />
            <Stat label="Hotels" value={`${hotels} · ${rooms} room types`} href="/admin/hotels" />
            <Stat label="Tours" value={String(tours)} href="/admin/tours" />
            <Stat label="Users" value={String(users)} href="/admin/users" />
          </>
        )}
        <Stat label="Upcoming hotel stays" value={String(upcoming)} href="/admin/bookings?status=upcoming" />
        {/* Revenue is for admins only. */}
        {isAdmin && <Stat label="Hotel booking value" value={money(revenue._sum.totalPrice ?? 0)} />}
        {isAdmin && <Stat label="Confirmed tour value" value={money(tourRevenue._sum.totalPrice ?? 0)} />}
        <Stat label="Open requests" value={String(pendingHotel + pendingTours)} />
      </dl>

      <div className="mb-4 mt-10 flex items-center justify-between">
        <h2 className="text-lg font-semibold">Latest hotel bookings</h2>
        <Link href="/admin/bookings" className="text-sm font-medium underline">
          View all
        </Link>
      </div>
      <BookingTable rows={latest} today={today} />
    </>
  );
}
