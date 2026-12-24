"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { MAX_TRAVELERS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { parseDay, parseJsonArray, toDay, todayUTC } from "@/lib/format";
import { notifyTourRequested, notifyTourStatus } from "@/lib/notify";
import { rateLimit, TOO_MANY } from "@/lib/rateLimit";
import type { FormState } from "@/lib/forms";
import { isTeam } from "@/lib/listings";
import { getCurrentUser, requireUser } from "@/lib/session";

const RequestSchema = z.object({
  travelers: z.coerce.number().int().min(1, "At least 1 traveler").max(MAX_TRAVELERS, `Up to ${MAX_TRAVELERS} travelers`),
  note: z.string().trim().max(1000, "Keep the note under 1000 characters"),
});

/** Guest requests a tour. The admin confirms or rejects it. */
export async function requestTour(itineraryId: string, _: FormState, fd: FormData): Promise<FormState> {
  const tour = await prisma.itinerary.findUnique({ where: { id: itineraryId } });
  if (!tour || !tour.published) return { error: "This tour is no longer available." };

  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(`/tours/${tour.slug}`)}`);
  if (!user.emailVerified) return { error: "Please confirm your email address first (see the banner at the top of the page)." };
  if (!rateLimit(`tour:${user.id}`, 10, 60 * 60_000)) return { error: TOO_MANY };

  const startDate = parseDay(fd.get("startDate"));
  if (!startDate) return { error: "Choose a start date." };
  if (startDate <= todayUTC()) return { error: "The start date must be in the future." };
  const parsed = RequestSchema.safeParse({ travelers: fd.get("travelers"), note: fd.get("note") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const departures = parseJsonArray(tour.departures);
  if (departures.length > 0 && !departures.includes(toDay(startDate))) {
    return { error: "Please choose one of the listed departure dates." };
  }
  const taken = await prisma.tourBooking.aggregate({
    where: { itineraryId, startDate, status: { in: ["pending", "confirmed"] } },
    _sum: { travelers: true },
  });
  const seatsLeft = tour.maxGroupSize - (taken._sum.travelers ?? 0);
  if (parsed.data.travelers > seatsLeft) {
    return { error: seatsLeft > 0 ? `Only ${seatsLeft} place(s) left on this date.` : "This date is full. Please choose another date." };
  }

  const request = await prisma.tourBooking.create({
    data: {
      itineraryId,
      userId: user.id,
      startDate,
      travelers: parsed.data.travelers,
      note: parsed.data.note,
      totalPrice: tour.pricePerPerson * parsed.data.travelers,
    },
  });
  after(() => notifyTourRequested(request.id));
  revalidatePath("/trips");
  revalidatePath("/admin", "layout");
  redirect("/trips?tour=requested#tours");
}

export async function cancelTour(tourBookingId: string): Promise<FormState> {
  const user = await requireUser();
  const booking = await prisma.tourBooking.findUnique({ where: { id: tourBookingId } });
  if (!booking || (booking.userId !== user.id && !isTeam(user))) return { error: "Request not found." };
  if (!["pending", "confirmed"].includes(booking.status)) return { error: "This request is already closed." };
  if (booking.startDate <= todayUTC()) return { error: "Tours that have started can't be cancelled." };

  await prisma.tourBooking.update({ where: { id: tourBookingId }, data: { status: "cancelled" } });
  after(() => notifyTourStatus(tourBookingId, booking.userId === user.id ? "customer" : "admin", "cancelled"));
  revalidatePath("/trips");
  revalidatePath("/admin", "layout");
  return undefined;
}
