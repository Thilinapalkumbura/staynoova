"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import type { FormState } from "@/lib/forms";
import { canHandleBookings } from "@/lib/listings";
import { notifyNewMessage } from "@/lib/notify";
import { rateLimit, TOO_MANY } from "@/lib/rateLimit";
import { requireUser } from "@/lib/session";

const Body = z.string().trim().min(1, "Write a message").max(2000, "Keep messages under 2000 characters");

/** Guest ↔ hotel conversation about a booking. The host, hotel staff and the Staynoova team answer. */
export async function sendMessage(bookingId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser(`/trips/${bookingId}`);
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { listing: { select: { id: true, hostId: true } } } });
  if (!booking || (booking.userId !== user.id && !(await canHandleBookings(user, booking.listing)))) return { error: "Booking not found." };

  const parsed = Body.safeParse(fd.get("body") ?? "");
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!rateLimit(`msg:${user.id}`, 20, 10 * 60_000)) return { error: TOO_MANY };

  const message = await prisma.message.create({ data: { bookingId, senderId: user.id, body: parsed.data } });
  after(() => notifyNewMessage(message.id));
  revalidatePath(`/trips/${bookingId}`);
  return { ok: "Sent" };
}
