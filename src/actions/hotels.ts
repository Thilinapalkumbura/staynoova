"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { todayUTC } from "@/lib/format";
import { parseBlockForm, parseHotelForm, parseRateForm, parseRoomForm, type FormState } from "@/lib/forms";
import { canManage } from "@/lib/listings";
import { requireUser } from "@/lib/session";
import { z } from "zod";

// Hotels and rooms can be managed by the hotel's host or by an admin.
// Only admins can choose (or change) which user hosts a hotel.

type Area = "host" | "admin";
const managePath = (area: Area, id: string) => (area === "admin" ? `/admin/hotels/${id}` : `/host/hotels/${id}`);

export async function saveHotel(area: Area, hotelId: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser("/host");
  const isAdmin = user.role === "admin";

  let currentHostId = user.id;
  if (hotelId) {
    const hotel = await prisma.listing.findUnique({ where: { id: hotelId }, select: { hostId: true } });
    if (!hotel || !canManage(user, hotel)) return { error: "Hotel not found." };
    currentHostId = hotel.hostId;
  }

  const countryId = String(fd.get("countryId") ?? "");
  const hostId = isAdmin ? String(fd.get("hostId") ?? "") : currentHostId;
  const [country, host] = await Promise.all([
    countryId ? prisma.country.findUnique({ where: { id: countryId }, select: { id: true } }) : null,
    hostId ? prisma.user.findUnique({ where: { id: hostId }, select: { id: true } }) : null,
  ]);
  const extra: Record<string, string[]> = {};
  if (!country) extra.countryId = ["Choose a country"];
  if (!host) extra.hostId = ["Choose a host"];

  const result = await parseHotelForm(fd, extra);
  if (!result.ok) return result.state;

  const data = { ...result.data, countryId, hostId };
  const id = hotelId
    ? (await prisma.listing.update({ where: { id: hotelId }, data })).id
    : (await prisma.listing.create({ data })).id;

  revalidatePath("/", "layout");
  // New hotels go straight to room setup.
  redirect(hotelId ? managePath(area, id) + "?saved=1" : managePath(area, id) + "?created=1#rooms");
}

export async function deleteHotel(area: Area, hotelId: string): Promise<FormState> {
  const user = await requireUser();
  const hotel = await prisma.listing.findUnique({ where: { id: hotelId }, select: { hostId: true } });
  if (!hotel || !canManage(user, hotel)) return { error: "Hotel not found." };

  const upcoming = await prisma.booking.count({
    where: { listingId: hotelId, status: { in: ACTIVE_STATUSES }, checkOut: { gt: todayUTC() } },
  });
  if (upcoming > 0) {
    return { error: `It has ${upcoming} upcoming booking${upcoming > 1 ? "s" : ""}. Cancel or reject them first.` };
  }
  await prisma.listing.delete({ where: { id: hotelId } });
  revalidatePath("/", "layout");
  redirect(area === "admin" ? "/admin/hotels" : "/host");
}

export async function saveRoom(hotelId: string, roomId: string | null, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const hotel = await prisma.listing.findUnique({ where: { id: hotelId }, select: { hostId: true } });
  if (!hotel || !canManage(user, hotel)) return { error: "Hotel not found." };
  if (roomId && !(await prisma.room.findFirst({ where: { id: roomId, listingId: hotelId }, select: { id: true } }))) {
    return { error: "Room not found." };
  }

  const result = await parseRoomForm(fd);
  if (!result.ok) return result.state;

  if (roomId) await prisma.room.update({ where: { id: roomId }, data: result.data });
  else await prisma.room.create({ data: { ...result.data, listingId: hotelId } });

  revalidatePath("/", "layout");
  return { ok: roomId ? "Room saved." : "Room added." };
}

export async function deleteRoom(roomId: string): Promise<FormState> {
  const user = await requireUser();
  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { listing: { select: { hostId: true } } } });
  if (!room || !canManage(user, room.listing)) return { error: "Room not found." };

  const upcoming = await prisma.booking.count({
    where: { roomId, status: { in: ACTIVE_STATUSES }, checkOut: { gt: todayUTC() } },
  });
  if (upcoming > 0) return { error: `This room has ${upcoming} upcoming booking(s). Cancel or reject them first.` };

  await prisma.room.delete({ where: { id: roomId } });
  revalidatePath("/", "layout");
  return undefined;
}

/** Loads a room and checks the user may manage its hotel. */
async function managedRoom(roomId: string) {
  const user = await requireUser();
  const room = await prisma.room.findUnique({ where: { id: roomId }, include: { listing: { select: { hostId: true } } } });
  return room && canManage(user, room.listing) ? room : null;
}

export async function addRate(roomId: string, _: FormState, fd: FormData): Promise<FormState> {
  if (!(await managedRoom(roomId))) return { error: "Room not found." };
  const parsed = parseRateForm(fd);
  if (!parsed.ok) return { error: parsed.error };
  await prisma.roomRate.create({ data: { roomId, ...parsed.data } });
  revalidatePath("/", "layout");
  return { ok: "Seasonal price added." };
}

export async function deleteRate(rateId: string): Promise<FormState> {
  const rate = await prisma.roomRate.findUnique({ where: { id: rateId } });
  if (!rate || !(await managedRoom(rate.roomId))) return { error: "Not found." };
  await prisma.roomRate.delete({ where: { id: rateId } });
  revalidatePath("/", "layout");
  return undefined;
}

export async function addBlock(roomId: string, _: FormState, fd: FormData): Promise<FormState> {
  const room = await managedRoom(roomId);
  if (!room) return { error: "Room not found." };
  const parsed = parseBlockForm(fd);
  if (!parsed.ok) return { error: parsed.error };
  if (parsed.data.rooms > room.quantity) return { error: `This room type only has ${room.quantity} room(s).` };
  await prisma.roomBlock.create({ data: { roomId, ...parsed.data } });
  revalidatePath("/", "layout");
  return { ok: "Dates blocked." };
}

export async function deleteBlock(blockId: string): Promise<FormState> {
  const block = await prisma.roomBlock.findUnique({ where: { id: blockId } });
  if (!block || !(await managedRoom(block.roomId))) return { error: "Not found." };
  await prisma.roomBlock.delete({ where: { id: blockId } });
  revalidatePath("/", "layout");
  return undefined;
}

// ---------- Hotel staff (e.g. reception) ----------
// Only the hotel's host or an admin can choose who works at a hotel.

const StaffEmail = z.string().trim().toLowerCase().pipe(z.email("Enter the email address of their Staynoova account"));

export async function addHotelStaff(hotelId: string, _: FormState, fd: FormData): Promise<FormState> {
  const user = await requireUser();
  const hotel = await prisma.listing.findUnique({ where: { id: hotelId }, select: { id: true, hostId: true } });
  if (!hotel || !canManage(user, hotel)) return { error: "Hotel not found." };

  const values = { email: String(fd.get("email") ?? "") };
  const parsed = StaffEmail.safeParse(values.email);
  if (!parsed.success) return { fieldErrors: { email: [parsed.error.issues[0].message] }, values };

  const person = await prisma.user.findUnique({ where: { email: parsed.data }, select: { id: true, name: true } });
  if (!person) {
    return { fieldErrors: { email: ["No account uses this email. Ask them to sign up first, then add them."] }, values };
  }
  if (person.id === hotel.hostId) return { fieldErrors: { email: ["That's the hotel's host."] }, values };

  const exists = await prisma.hotelStaff.findUnique({ where: { listingId_userId: { listingId: hotel.id, userId: person.id } } });
  if (exists) return { fieldErrors: { email: [`${person.name} already works at this hotel.`] }, values };

  await prisma.hotelStaff.create({ data: { listingId: hotel.id, userId: person.id } });
  revalidatePath("/", "layout");
  return { ok: `${person.name} can now handle this hotel's bookings.` };
}

export async function removeHotelStaff(staffId: string): Promise<FormState> {
  const user = await requireUser();
  const member = await prisma.hotelStaff.findUnique({ where: { id: staffId }, include: { listing: { select: { hostId: true } } } });
  if (!member || !canManage(user, member.listing)) return { error: "Not found." };
  await prisma.hotelStaff.delete({ where: { id: staffId } });
  revalidatePath("/", "layout");
  return undefined;
}
