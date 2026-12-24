import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cancelBooking, respondToBooking } from "@/actions/bookings";
import { sendMessage } from "@/actions/messages";
import { ActionButton } from "@/components/ActionButton";
import { MessageThread } from "@/components/MessageThread";
import { displayStatus, StatusBadge } from "@/components/StatusBadge";
import { prisma } from "@/lib/db";
import { bookingRef, fmtDate, money, nightsBetween, parseJsonArray, plural, todayUTC } from "@/lib/format";
import { canHandleBookings, isTeam, worksAt } from "@/lib/listings";
import { deadlineText, guestCanCancel, policyOf } from "@/lib/policies";
import { expireStaleRequests } from "@/lib/housekeeping";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Booking" };

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ requested?: string }>;
}) {
  const { id } = await params;
  const { requested } = await searchParams;
  const user = await requireUser(`/trips/${id}`);
  await expireStaleRequests();

  const booking = await prisma.booking.findUnique({
    where: { id },
    include: {
      room: true,
      listing: { include: { host: { select: { name: true, email: true } }, country: { select: { name: true } } } },
      user: { select: { name: true, email: true } },
      messages: { orderBy: { createdAt: "asc" }, include: { sender: { select: { id: true, name: true } } } },
    },
  });
  // Only the guest, the hotel (host or hotel staff) and the Staynoova team can see a booking.
  if (!booking) notFound();
  const manager = await canHandleBookings(user, booking.listing);
  if (booking.userId !== user.id && !manager) notFound();

  const { listing } = booking;
  const today = todayUTC();
  const nights = nightsBetween(booking.checkIn, booking.checkOut);
  const isGuest = booking.userId === user.id;
  const open = ["pending", "confirmed"].includes(booking.status) && booking.checkIn >= today;
  const canCancel = open && (manager || guestCanCancel(listing.cancellationPolicy, booking, today));
  const policy = policyOf(listing.cancellationPolicy);
  const back = isGuest
    ? { href: "/trips", label: "My trips" }
    : isTeam(user) && !(await worksAt(user, listing))
      ? { href: "/admin/bookings", label: user.role === "admin" ? "Admin bookings" : "Staff bookings" }
      : { href: "/host", label: "Host dashboard" };

  return (
    <div className="mx-auto max-w-3xl pt-8">
      {requested && booking.status === "pending" && (
        <div className="mb-6 rounded-2xl bg-green-50 p-5 text-green-900">
          <p className="text-lg font-semibold">✓ Booking request sent!</p>
          <p className="text-sm">
            {listing.title} will confirm your request. The rooms are held for you meanwhile. Reference {bookingRef(booking.id)}.
          </p>
        </div>
      )}

      <Link href={back.href} className="text-sm underline">
        ← {back.label}
      </Link>

      <div className="mt-4 overflow-hidden rounded-2xl border border-gray-200">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={parseJsonArray(listing.images)[0]} alt="" className="h-56 w-full bg-gray-100 object-cover" />
        <div className="space-y-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <Link href={`/hotels/${listing.id}`} className="text-2xl font-semibold hover:underline">
                {listing.title}
              </Link>
              <p className="text-gray-600">
                {listing.address || listing.city}, {listing.country.name}
              </p>
            </div>
            <StatusBadge status={displayStatus(booking.status, booking.checkOut, today)} long />
          </div>

          <dl className="grid grid-cols-2 gap-4 border-y border-gray-100 py-5 sm:grid-cols-3">
            <Info label="Check-in" value={`${fmtDate(booking.checkIn)}, from ${listing.checkInTime}`} />
            <Info label="Check-out" value={`${fmtDate(booking.checkOut)}, by ${listing.checkOutTime}`} />
            <Info label="Room" value={`${booking.rooms} × ${booking.room.name}`} />
            <Info label="Guests" value={plural(booking.guests, "guest")} />
            <Info label="Nights" value={String(nights)} />
            <Info label="Reference" value={bookingRef(booking.id)} />
          </dl>

          <div className="flex justify-between text-lg font-semibold">
            <span>Total</span>
            <span>{money(booking.totalPrice)}</span>
          </div>

          <p className="text-sm text-gray-600">
            {isGuest ? (
              <>Hotel contact: {listing.host.name} · {listing.host.email}</>
            ) : (
              <>Guest: {booking.user.name} · {booking.user.email}</>
            )}
          </p>

          <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm">
            <span className="font-medium">{policy.label} cancellation.</span>{" "}
            {booking.status === "pending"
              ? "You can withdraw this request at any time before the hotel answers."
              : deadlineText(listing.cancellationPolicy, booking.checkIn)}
            {booking.status === "pending" && booking.expiresAt && (
              <span className="mt-1 block text-gray-600">
                The hotel has until {booking.expiresAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC to
                answer, or the request expires.
              </span>
            )}
          </div>

          {open && (
            <div className="flex flex-wrap gap-2 border-t border-gray-100 pt-5">
              {manager && booking.status === "pending" && (
                <>
                  <ActionButton action={respondToBooking.bind(null, booking.id, "confirmed")} label="Confirm request" variant="success" />
                  <ActionButton action={respondToBooking.bind(null, booking.id, "rejected")} label="Decline" variant="danger" confirmText="Decline this request?" />
                </>
              )}
              {canCancel ? (
                <ActionButton
                  action={cancelBooking.bind(null, booking.id)}
                  label={isGuest && booking.status === "pending" ? "Withdraw request" : "Cancel booking"}
                  confirmText="Cancel this booking?"
                />
              ) : (
                <p className="text-sm text-gray-600">The free cancellation period has passed. Message the hotel if you need to change your plans.</p>
              )}
            </div>
          )}
        </div>
      </div>

      <section id="messages" className="mt-8 scroll-mt-24 rounded-2xl border border-gray-200 p-6">
        <h2 className="mb-4 text-lg font-semibold">Messages {isGuest ? `with ${listing.title}` : `with ${booking.user.name}`}</h2>
        <MessageThread
          action={sendMessage.bind(null, booking.id)}
          placeholder={isGuest ? "Ask the hotel a question…" : "Write to the guest…"}
          messages={booking.messages.map((m) => ({
            id: m.id,
            body: m.body,
            mine: m.senderId === user.id,
            author: m.senderId === booking.userId ? m.sender.name : `${m.sender.name} (${listing.title})`,
            at: m.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" }),
          }))}
        />
      </section>
    </div>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase text-gray-500">{label}</dt>
      <dd className="mt-1 font-medium">{value}</dd>
    </div>
  );
}
