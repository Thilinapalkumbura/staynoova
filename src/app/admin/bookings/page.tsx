import type { Prisma } from "@prisma/client";
import type { Metadata } from "next";
import Link from "next/link";
import { adminDeleteBooking, adminSetBookingStatus } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { BookingCreateForm } from "@/components/admin/BookingCreateForm";
import { PageHeader, SearchBox } from "@/components/admin/ui";
import { BookingTable } from "@/components/BookingTable";
import { prisma } from "@/lib/db";
import { plural, todayUTC } from "@/lib/format";
import { expireStaleRequests } from "@/lib/housekeeping";
import { requireTeam } from "@/lib/session";

export const metadata: Metadata = { title: "Hotel bookings" };

const FILTERS = {
  all: "All",
  pending: "Requests",
  upcoming: "Upcoming",
  past: "Completed",
  closed: "Cancelled, declined & expired",
} as const;
type Filter = keyof typeof FILTERS;

export default async function AdminBookings({ searchParams }: { searchParams: Promise<{ q?: string; status?: string }> }) {
  const me = await requireTeam();
  const sp = await searchParams;
  const term = (sp.q ?? "").trim();
  const filter: Filter = sp.status && sp.status in FILTERS ? (sp.status as Filter) : "all";
  const today = todayUTC();
  await expireStaleRequests();

  const where: Prisma.BookingWhereInput = {
    ...(filter === "pending" && { status: "pending" }),
    ...(filter === "upcoming" && { status: "confirmed", checkOut: { gt: today } }),
    ...(filter === "past" && { status: "confirmed", checkOut: { lte: today } }),
    ...(filter === "closed" && { status: { in: ["cancelled", "rejected", "expired"] } }),
    ...(term && {
      OR: [
        { id: { endsWith: term.toLowerCase() } },
        { user: { name: { contains: term, mode: "insensitive" } } },
        { user: { email: { contains: term, mode: "insensitive" } } },
        { listing: { title: { contains: term, mode: "insensitive" } } },
        { listing: { city: { contains: term, mode: "insensitive" } } },
      ],
    }),
  };

  const [bookings, users, hotels] = await Promise.all([
    prisma.booking.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        room: { select: { name: true } },
        listing: { select: { id: true, title: true } },
      },
      orderBy: { checkIn: "desc" },
      take: 300,
    }),
    prisma.user.findMany({ select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }),
    prisma.listing.findMany({
      select: { title: true, city: true, rooms: { select: { id: true, name: true, capacity: true, pricePerNight: true } } },
      orderBy: { title: "asc" },
    }),
  ]);

  return (
    <>
      <PageHeader title="Hotel bookings" sub={`${plural(bookings.length, "booking")} shown`} />

      <details className="mb-8 rounded-2xl border border-gray-200 p-5">
        <summary className="cursor-pointer list-none font-semibold">+ Add a booking for a guest (confirmed immediately)</summary>
        <div className="mt-4">
          <BookingCreateForm users={users} hotels={hotels} />
        </div>
      </details>

      <div className="mb-3 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([key, label]) => (
          <Link
            key={key}
            href={`/admin/bookings?${new URLSearchParams({ ...(term && { q: term }), ...(key !== "all" && { status: key }) })}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              filter === key ? "bg-gray-900 text-white" : "border border-gray-300 hover:bg-gray-50"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>
      <SearchBox placeholder="Search guest, email, hotel, city or reference" defaultValue={term}>
        {filter !== "all" && <input type="hidden" name="status" value={filter} />}
      </SearchBox>

      <BookingTable
        rows={bookings}
        today={today}
        extraActions={(b) => (
          <>
            {["cancelled", "rejected", "expired"].includes(b.status) && (
              <ActionButton action={adminSetBookingStatus.bind(null, b.id, "confirmed")} label="Restore" />
            )}
            {me.role === "admin" && (
              <ActionButton
                action={adminDeleteBooking.bind(null, b.id)}
                label="Delete"
                variant="danger"
                confirmText="Permanently delete this booking record?"
              />
            )}
          </>
        )}
      />
    </>
  );
}
