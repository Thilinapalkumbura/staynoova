"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { MAX_NIGHTS, MAX_ROOMS_PER_BOOKING } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { nightsBetween, parseDay, todayUTC } from "@/lib/format";
import type { FormState } from "@/lib/forms";
import { expireStaleRequests, requestExpiry } from "@/lib/housekeeping";
import { canHandleBookings, roomAvailability, worksAt } from "@/lib/listings";
import { guestCanCancel, policyOf } from "@/lib/policies";
import { stayPrice } from "@/lib/pricing";
import { isOneOf } from "@/lib/guards";
import { rateLimit, TOO_MANY } from "@/lib/rateLimit";
import { notifyBookingRequested, notifyBookingStatus } from "@/lib/notify";
import { getCurrentUser, requireUser } from "@/lib/session";

class NotAvailable extends Error {}

/** Guest sends a booking request for a room type. It holds the rooms until the hotel responds. */
export async function requestBooking(_: FormState, fd: FormData): Promise<FormState> {
  const roomId = String(fd.get("roomId") ?? "");
  const rawIn = String(fd.get("checkIn") ?? "");
  const rawOut = String(fd.get("checkOut") ?? "");
  const rooms = Number(fd.get("rooms"));
  const guests = Number(fd.get("guests"));

  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { listing: true, rates: true } });
  if (!room) return { error: "This room is no longer available." };

  const user = await getCurrentUser();
  if (!user) {
    const back = `/hotels/${room.listingId}?checkIn=${rawIn}&checkOut=${rawOut}&guests=${guests || 2}`;
    redirect(`/login?next=${encodeURIComponent(back)}`);
  }
  if (!user.emailVerified) return { error: "Please confirm your email address first (see the banner at the top of the page)." };
  if (!rateLimit(`book:${user.id}`, 10, 60 * 60_000)) return { error: TOO_MANY };

  const checkIn = parseDay(rawIn);
  const checkOut = parseDay(rawOut);
  if (!checkIn || !checkOut) return { error: "Choose your check-in and check-out dates first." };
  if (checkIn < todayUTC()) return { error: "Check-in can't be in the past." };
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) return { error: "Check-out must be after check-in." };
  if (nights > MAX_NIGHTS) return { error: `Stays are limited to ${MAX_NIGHTS} nights.` };
  if (!Number.isInteger(rooms) || rooms < 1 || rooms > MAX_ROOMS_PER_BOOKING) return { error: "Choose the number of rooms." };
  if (!Number.isInteger(guests) || guests < 1) return { error: "Enter the number of guests." };
  if (guests > room.capacity * rooms) {
    return { error: `${rooms} × ${room.name} fits up to ${room.capacity * rooms} guests. Add rooms or choose a bigger room.` };
  }
  if (room.listing.hostId === user.id) return { error: "You can't book your own hotel." };

  await expireStaleRequests();
  const price = stayPrice(room.pricePerNight, room.rates, checkIn, nights);

  let bookingId: string;
  try {
    // Check availability and insert in one transaction so rooms can't be overbooked.
    bookingId = await prisma.$transaction(async (tx) => {
      const free = (await roomAvailability(tx, [room], checkIn, checkOut)).get(room.id) ?? 0;
      if (free < rooms) throw new NotAvailable(String(free));
      const b = await tx.booking.create({
        data: {
          listingId: room.listingId,
          roomId,
          userId: user.id,
          checkIn,
          checkOut,
          rooms,
          guests,
          totalPrice: price.total * rooms,
          status: "pending",
          expiresAt: requestExpiry(),
        },
      });
      return b.id;
    });
  } catch (e) {
    if (e instanceof NotAvailable) {
      return { error: e.message === "0" ? "This room is sold out for your dates." : `Only ${e.message} room(s) of this type are left for your dates.` };
    }
    throw e;
  }

  after(() => notifyBookingRequested(bookingId));
  revalidatePath("/", "layout");
  redirect(`/trips/${bookingId}?requested=1`);
}

/**
 * Guest withdraws a request, or cancels a confirmed booking within the hotel's cancellation policy.
 * The hotel (host or hotel staff) and the Staynoova team can cancel any upcoming booking.
 */
export async function cancelBooking(bookingId: string): Promise<FormState> {
  const user = await requireUser();
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { listing: { select: { id: true, hostId: true, cancellationPolicy: true } } },
  });
  if (!booking) return { error: "Booking not found." };
  const handles = await canHandleBookings(user, booking.listing);
  if (booking.userId !== user.id && !handles) return { error: "Booking not found." };
  if (!["pending", "confirmed"].includes(booking.status)) return { error: "This booking is already closed." };
  if (booking.checkIn < todayUTC()) return { error: "Stays that have started can't be cancelled." };
  const isGuestOnly = booking.userId === user.id && !handles;
  if (isGuestOnly && !guestCanCancel(booking.listing.cancellationPolicy, booking, todayUTC())) {
    return {
      error: `The free cancellation period has passed. ${policyOf(booking.listing.cancellationPolicy).text} Please message the hotel.`,
    };
  }

  await prisma.booking.update({ where: { id: bookingId }, data: { status: "cancelled" } });
  const by = booking.userId === user.id ? "guest" : (await worksAt(user, booking.listing)) ? "hotel" : "admin";
  after(() => notifyBookingStatus(bookingId, by, "cancelled"));
  revalidatePath("/", "layout");
  return undefined;
}

/** The hotel (host or hotel staff) or the Staynoova team accepts or rejects a pending request. */
export async function respondToBooking(bookingId: string, decision: "confirmed" | "rejected"): Promise<FormState> {
  const user = await requireUser();
  if (!isOneOf(decision, ["confirmed", "rejected"] as const)) return { error: "Invalid decision." };
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { listing: { select: { id: true, hostId: true } } },
  });
  if (!booking || !(await canHandleBookings(user, booking.listing))) return { error: "Booking not found." };
  if (booking.status !== "pending") return { error: `This request is already ${booking.status}.` };
  if (booking.expiresAt && booking.expiresAt < new Date()) {
    await expireStaleRequests(true);
    return { error: "This request has expired and the rooms were released." };
  }

  // Only change it if it's still pending (guards against a double click or a parallel expiry).
  const res = await prisma.booking.updateMany({ where: { id: bookingId, status: "pending" }, data: { status: decision } });
  if (res.count === 0) return { error: "This request was already handled." };
  const by = (await worksAt(user, booking.listing)) ? "hotel" : "admin";
  after(() => notifyBookingStatus(bookingId, by, decision));
  revalidatePath("/", "layout");
  return undefined;
}
