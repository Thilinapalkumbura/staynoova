"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { MAX_NIGHTS } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { nightsBetween, parseDay, slugify } from "@/lib/format";
import { parseCountryForm, parseTourForm, type FormState } from "@/lib/forms";
import { isOneOf } from "@/lib/guards";
import { roomAvailability } from "@/lib/listings";
import { requestExpiry } from "@/lib/housekeeping";
import { stayPrice } from "@/lib/pricing";
import { notifyBookingStatus, notifyTourStatus, sendInviteEmail, sendPasswordResetEmail } from "@/lib/notify";
import { requireAdmin, requireTeam } from "@/lib/session";
import { createToken } from "@/lib/tokens";
import { z } from "zod";

// Every action re-checks the caller's role: server actions are public endpoints.
// requireTeam = admins and company staff (bookings, tour requests, reviews); requireAdmin = admins only.

/** Admin changes can affect any page, so refresh everything. */
const refreshAll = () => revalidatePath("/", "layout");

// ---------- Countries ----------

export async function saveCountry(countryId: string | null, _: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const result = await parseCountryForm(fd);
  if (!result.ok) return result.state;

  const slug = slugify(result.data.name);
  const clash = await prisma.country.findFirst({
    where: { OR: [{ name: result.data.name }, { slug }], ...(countryId ? { id: { not: countryId } } : {}) },
  });
  if (clash) return { error: "A country with this name already exists.", values: { name: result.data.name } };

  const data = { ...result.data, slug };
  // Keep the existing image when editing without providing a new one.
  if (countryId) {
    await prisma.country.update({ where: { id: countryId }, data: data.image ? data : { ...data, image: undefined } });
  } else {
    await prisma.country.create({ data });
  }
  refreshAll();
  return { ok: countryId ? "Country saved." : `${result.data.name} added.` };
}

export async function deleteCountry(countryId: string): Promise<FormState> {
  await requireAdmin();
  const country = await prisma.country.findUnique({
    where: { id: countryId },
    include: { _count: { select: { hotels: true, itineraries: true } } },
  });
  if (!country) return { error: "Country not found." };
  if (country._count.hotels || country._count.itineraries) {
    return { error: `Move or delete its ${country._count.hotels} hotel(s) and ${country._count.itineraries} tour(s) first.` };
  }
  await prisma.country.delete({ where: { id: countryId } });
  refreshAll();
  return undefined;
}

// ---------- Tours (itineraries) ----------

export async function saveTour(tourId: string | null, _: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const countryId = String(fd.get("countryId") ?? "");
  const country = countryId ? await prisma.country.findUnique({ where: { id: countryId } }) : null;

  const result = await parseTourForm(fd, country ? {} : { countryId: ["Choose a country"] });
  if (!result.ok) return result.state;
  const { days, ...tour } = result.data;

  // Only link hotels that exist.
  const hotelIds = [...new Set(days.map((d) => d.listingId).filter((x): x is string => Boolean(x)))];
  const known = new Set(
    (await prisma.listing.findMany({ where: { id: { in: hotelIds } }, select: { id: true } })).map((h) => h.id),
  );
  const dayRows = days.map((d) => ({ ...d, listingId: d.listingId && known.has(d.listingId) ? d.listingId : null }));

  // Unique, readable URL slug.
  const base = slugify(tour.title) || "tour";
  let slug = base;
  for (let n = 2; await prisma.itinerary.findFirst({ where: { slug, ...(tourId ? { id: { not: tourId } } : {}) } }); n++) {
    slug = `${base}-${n}`;
  }

  if (tourId) {
    if (!(await prisma.itinerary.findUnique({ where: { id: tourId }, select: { id: true } }))) return { error: "Tour not found." };
    await prisma.$transaction([
      prisma.itinerary.update({ where: { id: tourId }, data: { ...tour, slug, countryId } }),
      prisma.itineraryDay.deleteMany({ where: { itineraryId: tourId } }),
      prisma.itineraryDay.createMany({ data: dayRows.map((d) => ({ ...d, itineraryId: tourId })) }),
    ]);
  } else {
    await prisma.itinerary.create({ data: { ...tour, slug, countryId, days: { create: dayRows } } });
  }
  refreshAll();
  redirect("/admin/tours");
}

export async function deleteTour(tourId: string): Promise<FormState> {
  await requireAdmin();
  await prisma.itinerary.deleteMany({ where: { id: tourId } });
  refreshAll();
  return undefined;
}

export async function setTourRequestStatus(
  requestId: string,
  status: "confirmed" | "rejected" | "cancelled" | "pending",
): Promise<FormState> {
  await requireTeam();
  if (!isOneOf(status, ["confirmed", "rejected", "cancelled", "pending"] as const)) return { error: "Invalid status." };
  const res = await prisma.tourBooking.updateMany({ where: { id: requestId }, data: { status } });
  if (res.count === 0) return { error: "Request not found." };
  if (status !== "pending") after(() => notifyTourStatus(requestId, "admin", status));
  refreshAll();
  return undefined;
}

export async function deleteTourRequest(requestId: string): Promise<FormState> {
  await requireAdmin();
  await prisma.tourBooking.deleteMany({ where: { id: requestId } });
  refreshAll();
  return undefined;
}

// ---------- Hotel bookings ----------

/** Admin records a booking for a guest (e.g. a phone booking). Created as confirmed. */
export async function adminCreateBooking(_: FormState, fd: FormData): Promise<FormState> {
  await requireTeam();

  const userId = String(fd.get("userId") ?? "");
  const roomId = String(fd.get("roomId") ?? "");
  const checkIn = parseDay(fd.get("checkIn"));
  const checkOut = parseDay(fd.get("checkOut"));
  const rooms = Number(fd.get("rooms"));
  const guests = Number(fd.get("guests"));

  if (!userId) return { error: "Choose a guest." };
  if (!roomId) return { error: "Choose a hotel room." };
  if (!checkIn || !checkOut) return { error: "Choose check-in and check-out dates." };
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) return { error: "Check-out must be after check-in." };
  if (nights > MAX_NIGHTS) return { error: `Stays are limited to ${MAX_NIGHTS} nights.` };
  if (!Number.isInteger(rooms) || rooms < 1) return { error: "Enter the number of rooms." };
  if (!Number.isInteger(guests) || guests < 1) return { error: "Enter the number of guests." };

  const [user, room] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { id: true } }),
    prisma.room.findUnique({ where: { id: roomId }, include: { rates: true } }),
  ]);
  if (!user) return { error: "Guest not found." };
  if (!room) return { error: "Room not found." };
  if (guests > room.capacity * rooms) return { error: `${rooms} room(s) fit up to ${room.capacity * rooms} guests.` };

  const created = await prisma.$transaction(async (tx) => {
    const free = (await roomAvailability(tx, [room], checkIn, checkOut)).get(room.id) ?? 0;
    if (free < rooms) return null;
    return tx.booking.create({
      data: {
        listingId: room.listingId, roomId, userId, checkIn, checkOut, rooms, guests,
        totalPrice: stayPrice(room.pricePerNight, room.rates, checkIn, nights).total * rooms, status: "confirmed",
      },
    });
  });
  if (!created) return { error: "Not enough rooms of this type are free for those dates." };
  after(() => notifyBookingStatus(created.id, "admin", "confirmed")); // sends the guest a confirmation

  refreshAll();
  return { ok: `Booking created (${created.id.slice(-8).toUpperCase()}).` };
}

export async function adminSetBookingStatus(
  bookingId: string,
  status: "confirmed" | "rejected" | "cancelled" | "pending",
): Promise<FormState> {
  await requireTeam();
  if (!isOneOf(status, ["confirmed", "rejected", "cancelled", "pending"] as const)) return { error: "Invalid status." };
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: { room: true } });
  if (!booking) return { error: "Booking not found." };

  // Re-activating a closed booking must not overbook the room.
  const wasActive = ["pending", "confirmed"].includes(booking.status);
  if (!wasActive && (status === "confirmed" || status === "pending")) {
    const free = (await roomAvailability(prisma, [booking.room], booking.checkIn, booking.checkOut, booking.id)).get(booking.roomId) ?? 0;
    if (free < booking.rooms) return { error: "Can't restore: those rooms are now taken." };
  }
  await prisma.booking.update({
    where: { id: bookingId },
    data: { status, ...(status === "pending" ? { expiresAt: requestExpiry() } : {}) },
  });
  if (status !== "pending" && status !== booking.status) after(() => notifyBookingStatus(bookingId, "admin", status));
  refreshAll();
  return undefined;
}

export async function adminDeleteBooking(bookingId: string): Promise<FormState> {
  await requireAdmin();
  await prisma.booking.deleteMany({ where: { id: bookingId } });
  refreshAll();
  return undefined;
}

// ---------- Users ----------

const ROLES = ["user", "staff", "admin"] as const;
type Role = (typeof ROLES)[number];

const NewUserSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(80),
  email: z.string().trim().toLowerCase().pipe(z.email("Enter a valid email")),
  role: z.enum(ROLES, "Choose a role"),
  password: z.union([z.literal(""), z.string().min(8, "Use at least 8 characters").max(100)]),
});

/**
 * Admin creates an account. With a password, the account is ready to use (email counted as
 * confirmed). Without one, the person gets an invitation email to choose their own password.
 */
export async function adminCreateUser(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const values = { name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? ""), role: String(fd.get("role") ?? "user") };
  const parsed = NewUserSchema.safeParse({ ...values, password: fd.get("password") ?? "" });
  if (!parsed.success) return { fieldErrors: z.flattenError(parsed.error).fieldErrors, values };
  const { name, email, role, password } = parsed.data;

  if (await prisma.user.findUnique({ where: { email } })) {
    return { fieldErrors: { email: ["A user with this email already exists"] }, values };
  }
  const user = await prisma.user.create({
    data: {
      name,
      email,
      role,
      passwordHash: password ? await bcrypt.hash(password, 10) : null,
      emailVerified: password ? new Date() : null,
    },
  });
  if (!password) {
    const token = await createToken(user.id, "invite");
    after(() => sendInviteEmail(user, token, admin.name));
  }
  refreshAll();
  return {
    ok: password
      ? `${name} (${role}) was created and can log in now.`
      : `${name} (${role}) was created. An invitation to set a password was sent to ${email}.`,
  };
}

/** Emails a user a link to set a new password (also works for Google/Facebook-only accounts). */
export async function adminSendPasswordLink(userId: string): Promise<FormState> {
  await requireAdmin();
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return { error: "User not found." };
  const token = await createToken(user.id, "reset");
  after(() => sendPasswordResetEmail(user, token));
  refreshAll();
  return undefined;
}

export async function adminSetRole(userId: string, role: Role): Promise<FormState> {
  const admin = await requireAdmin();
  if (!isOneOf(role, ROLES)) return { error: "Invalid role." };
  if (userId === admin.id) return { error: "You can't change your own role." };
  await prisma.user.updateMany({ where: { id: userId }, data: { role } });
  refreshAll();
  return undefined;
}

export async function adminDeleteUser(userId: string): Promise<FormState> {
  const admin = await requireAdmin();
  if (userId === admin.id) return { error: "You can't delete your own account." };
  await prisma.user.deleteMany({ where: { id: userId } });
  refreshAll();
  return undefined;
}

// ---------- Reviews ----------

export async function adminDeleteReview(reviewId: string): Promise<FormState> {
  await requireTeam();
  await prisma.review.deleteMany({ where: { id: reviewId } });
  refreshAll();
  return undefined;
}

// ---------- Email ----------

/** Sends a test email to the signed-in admin to check the SMTP settings. */
export async function sendTestEmail(): Promise<FormState> {
  const admin = await requireAdmin();
  await sendEmail(admin.email, {
    subject: "Staynoova test email",
    heading: "Your email settings work",
    lines: ["This is a test message from the Staynoova admin panel."],
    cta: { label: "Open admin", path: "/admin" },
  });
  const last = await prisma.emailLog.findFirst({ where: { to: admin.email }, orderBy: { createdAt: "desc" } });
  refreshAll();
  if (last?.status === "sent") return { ok: `Sent to ${admin.email}.` };
  if (last?.status === "failed") return { error: `Sending failed: ${last.error}` };
  return { ok: "SMTP isn't configured, so the email was only logged below." };
}
