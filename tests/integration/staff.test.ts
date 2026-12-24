import { beforeEach, describe, expect, it } from "vitest";
import {
  adminCreateBooking,
  adminCreateUser,
  adminDeleteBooking,
  adminDeleteReview,
  adminDeleteUser,
  adminSetBookingStatus,
  adminSetRole,
  deleteCountry,
  deleteTour,
  deleteTourRequest,
  saveCountry,
  sendTestEmail,
  setTourRequestStatus,
} from "@/actions/admin";
import { cancelBooking, respondToBooking } from "@/actions/bookings";
import { addBlock, addHotelStaff, addRate, deleteHotel, deleteRoom, removeHotelStaff, saveHotel, saveRoom } from "@/actions/hotels";
import { sendMessage } from "@/actions/messages";
import { cancelTour } from "@/actions/tours";
import { prisma } from "@/lib/db";
import { canHandleBookings, canManage, isTeam, worksAt } from "@/lib/listings";
import { requireTeam } from "@/lib/session";
import { emails, form, loginAs, makeBooking, makeHotel, makeUser, resetDb, ymd } from "../helpers/db";
import { flushAfter, NotFoundError } from "../helpers/next";

beforeEach(resetDb);

async function makeTourRequest(userId: string) {
  const country = await prisma.country.create({ data: { name: `T${Math.random()}`, slug: `t-${Math.random()}` } });
  const tour = await prisma.itinerary.create({
    data: { title: "Hill Country", slug: `hill-${Math.random()}`, summary: "s", description: "d", countryId: country.id, pricePerPerson: 100, images: "[]", published: true },
  });
  return prisma.tourBooking.create({ data: { itineraryId: tour.id, userId, startDate: new Date(Date.now() + 30 * 864e5), travelers: 2, totalPrice: 200 } });
}

describe("permission helpers", () => {
  it("separate managing a hotel from handling its bookings", async () => {
    const host = await makeUser();
    const other = await makeUser();
    const admin = await makeUser({ role: "admin" });
    const staff = await makeUser({ role: "staff" });
    const reception = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    await prisma.hotelStaff.create({ data: { listingId: hotel.id, userId: reception.id } });

    expect([host, admin, staff, reception, other].map((u) => canManage(u, hotel))).toEqual([true, true, false, false, false]);
    expect(await Promise.all([host, admin, staff, reception, other].map((u) => canHandleBookings(u, hotel)))).toEqual([
      true, true, true, true, false,
    ]);
    expect(await Promise.all([host, admin, staff, reception, other].map((u) => worksAt(u, hotel)))).toEqual([
      true, false, false, true, false,
    ]);
    expect([admin, staff, host].map(isTeam)).toEqual([true, true, false]);
  });

  it("requireTeam lets admins and staff in, and 404s everyone else", async () => {
    await loginAs(await makeUser({ role: "staff" }));
    expect((await requireTeam()).role).toBe("staff");
    await loginAs(await makeUser({ role: "admin" }));
    expect((await requireTeam()).role).toBe("admin");
    await loginAs(await makeUser());
    await expect(requireTeam()).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("company staff", () => {
  it("handle any hotel's bookings, messages, tour requests and reviews", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    await loginAs(await makeUser({ role: "staff", name: "Sam Support" }));

    const pending = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending" });
    expect(await respondToBooking(pending.id, "confirmed")).toBeUndefined();
    expect((await prisma.booking.findUnique({ where: { id: pending.id } }))?.status).toBe("confirmed");

    expect(await sendMessage(pending.id, undefined, form({ body: "Hello from Staynoova support" }))).toEqual({ ok: "Sent" });

    // Cancelling as the Staynoova team tells the guest it was the team, not the hotel.
    expect(await cancelBooking(pending.id)).toBeUndefined();
    await flushAfter();
    expect((await emails()).some((e) => e.to === guest.email && e.text.includes("cancelled by the Staynoova team"))).toBe(true);

    const closed = await makeBooking({ hotel, userId: guest.id, from: 20, nights: 1, status: "cancelled" });
    expect(await adminSetBookingStatus(closed.id, "confirmed")).toBeUndefined();

    const phone = await adminCreateBooking(
      undefined,
      form({ userId: guest.id, roomId: hotel.rooms[0].id, checkIn: ymd(40), checkOut: ymd(42), rooms: 1, guests: 1 }),
    );
    expect(phone?.ok).toMatch(/Booking created/);

    const request = await makeTourRequest(guest.id);
    expect(await setTourRequestStatus(request.id, "confirmed")).toBeUndefined();
    expect(await cancelTour(request.id)).toBeUndefined();

    const review = await prisma.review.create({ data: { listingId: hotel.id, userId: guest.id, rating: 1, comment: "Spam spam" } });
    expect(await adminDeleteReview(review.id)).toBeUndefined();
    expect(await prisma.review.count()).toBe(0);
  });

  it("can't manage users, hotels, countries, tours or emails, or delete records", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    const booking = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2 });
    const request = await makeTourRequest(guest.id);
    await loginAs(await makeUser({ role: "staff" }));

    const adminOnly = [
      () => adminDeleteBooking(booking.id),
      () => deleteTourRequest(request.id),
      () => adminSetRole(guest.id, "admin"),
      () => adminCreateUser(undefined, form({ name: "X Y", email: "x@test.local", role: "admin", password: "" })),
      () => adminDeleteUser(guest.id),
      () => saveCountry(null, undefined, form({ name: "Nowhere" })),
      () => deleteCountry(hotel.countryId),
      () => deleteTour(request.itineraryId),
      () => sendTestEmail(),
    ];
    for (const call of adminOnly) await expect(call()).rejects.toBeInstanceOf(NotFoundError);

    // Hotel details stay with the host and admins.
    expect(await deleteRoom(hotel.rooms[0].id)).toEqual({ error: "Room not found." });
    expect(await saveRoom(hotel.id, null, undefined, form({ name: "Suite" }))).toEqual({ error: "Hotel not found." });
    expect(await addRate(hotel.rooms[0].id, undefined, form({}))).toEqual({ error: "Room not found." });
    expect(await addHotelStaff(hotel.id, undefined, form({ email: guest.email }))).toEqual({ error: "Hotel not found." });
    expect(await deleteHotel("admin", hotel.id)).toEqual({ error: "Hotel not found." });

    expect(await prisma.booking.count()).toBe(1);
    expect(await prisma.tourBooking.count()).toBe(1);
    expect((await prisma.user.findUnique({ where: { id: guest.id } }))?.role).toBe("user");
  });

  it("admins can give and take the staff role, and only valid roles", async () => {
    const admin = await makeUser({ role: "admin" });
    const person = await makeUser();
    await loginAs(admin);
    expect(await adminSetRole(person.id, "staff")).toBeUndefined();
    expect((await prisma.user.findUnique({ where: { id: person.id } }))?.role).toBe("staff");
    expect(await adminSetRole(person.id, "user")).toBeUndefined();
    expect(await adminSetRole(person.id, "owner" as "user")).toEqual({ error: "Invalid role." });

    const created = await adminCreateUser(undefined, form({ name: "New Staff", email: "new-staff@test.local", role: "staff", password: "a-long-password" }));
    expect(created?.ok).toMatch(/\(staff\)/);
    expect(await adminCreateUser(undefined, form({ name: "Bad Role", email: "bad@test.local", role: "owner", password: "" }))).toMatchObject({
      fieldErrors: { role: expect.any(Array) },
    });
  });
});

describe("hotel staff", () => {
  async function setup() {
    const host = await makeUser({ name: "Hotel Host" });
    const guest = await makeUser();
    const reception = await makeUser({ name: "Rani Reception", email: "rani@test.local" });
    const hotel = await makeHotel({ hostId: host.id });
    const otherHotel = await makeHotel({ hostId: (await makeUser()).id });
    await loginAs(host);
    expect(await addHotelStaff(hotel.id, undefined, form({ email: " RANI@test.local " }))).toEqual({
      ok: "Rani Reception can now handle this hotel's bookings.",
    });
    return { host, guest, reception, hotel, otherHotel };
  }

  it("handle their hotel's bookings and messages, as the hotel", async () => {
    const { guest, reception, hotel } = await setup();
    const pending = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending" });
    const confirmed = await makeBooking({ hotel, userId: guest.id, from: 20, nights: 2 });
    await loginAs(reception);

    expect(await respondToBooking(pending.id, "rejected")).toBeUndefined();
    expect(await sendMessage(confirmed.id, undefined, form({ body: "Your room is ready early." }))).toEqual({ ok: "Sent" });
    expect(await cancelBooking(confirmed.id)).toBeUndefined();
    await flushAfter();
    // The guest is told the hotel cancelled (not the Staynoova team).
    expect((await emails()).some((e) => e.to === guest.email && e.text.includes("cancelled by the hotel"))).toBe(true);
  });

  it("can't touch other hotels, or manage their own hotel", async () => {
    const { guest, reception, hotel, otherHotel } = await setup();
    const elsewhere = await makeBooking({ hotel: otherHotel, userId: guest.id, from: 10, nights: 2, status: "pending" });
    await loginAs(reception);

    expect(await respondToBooking(elsewhere.id, "confirmed")).toEqual({ error: "Booking not found." });
    expect(await cancelBooking(elsewhere.id)).toEqual({ error: "Booking not found." });
    expect(await sendMessage(elsewhere.id, undefined, form({ body: "hi" }))).toEqual({ error: "Booking not found." });

    expect(await saveHotel("host", hotel.id, undefined, form({ title: "Renamed" }))).toEqual({ error: "Hotel not found." });
    expect(await saveRoom(hotel.id, null, undefined, form({ name: "Suite" }))).toEqual({ error: "Hotel not found." });
    expect(await deleteRoom(hotel.rooms[0].id)).toEqual({ error: "Room not found." });
    expect(await addRate(hotel.rooms[0].id, undefined, form({}))).toEqual({ error: "Room not found." });
    expect(await addBlock(hotel.rooms[0].id, undefined, form({}))).toEqual({ error: "Room not found." });
    expect(await deleteHotel("host", hotel.id)).toEqual({ error: "Hotel not found." });
    expect(await addHotelStaff(hotel.id, undefined, form({ email: guest.email }))).toEqual({ error: "Hotel not found." });
    const [member] = await prisma.hotelStaff.findMany();
    expect(await removeHotelStaff(member.id)).toEqual({ error: "Not found." });
    await expect(sendTestEmail()).rejects.toBeInstanceOf(NotFoundError);

    expect((await prisma.booking.findUnique({ where: { id: elsewhere.id } }))?.status).toBe("pending");
    expect(await prisma.listing.count()).toBe(2);
    expect(await prisma.hotelStaff.count()).toBe(1);
  });

  it("lose access as soon as they're removed, or their account is deleted", async () => {
    const { host, guest, reception, hotel } = await setup();
    const pending = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending" });
    const [member] = await prisma.hotelStaff.findMany();

    expect(await removeHotelStaff(member.id)).toBeUndefined();
    await loginAs(reception);
    expect(await respondToBooking(pending.id, "confirmed")).toEqual({ error: "Booking not found." });

    await loginAs(host);
    await addHotelStaff(hotel.id, undefined, form({ email: reception.email }));
    await prisma.user.delete({ where: { id: reception.id } });
    expect(await prisma.hotelStaff.count()).toBe(0);
  });

  it("are added only with a real, new account, by the host or an admin", async () => {
    const { host, guest, reception, hotel } = await setup();

    expect(await addHotelStaff(hotel.id, undefined, form({ email: "not-an-email" }))).toMatchObject({ fieldErrors: { email: expect.any(Array) } });
    expect(await addHotelStaff(hotel.id, undefined, form({ email: "nobody@test.local" }))).toMatchObject({
      fieldErrors: { email: ["No account uses this email. Ask them to sign up first, then add them."] },
    });
    expect(await addHotelStaff(hotel.id, undefined, form({ email: host.email }))).toMatchObject({ fieldErrors: { email: ["That's the hotel's host."] } });
    expect(await addHotelStaff(hotel.id, undefined, form({ email: reception.email }))).toMatchObject({
      fieldErrors: { email: ["Rani Reception already works at this hotel."] },
    });

    // Another host can't add staff to this hotel; an admin can.
    await loginAs(await makeUser());
    expect(await addHotelStaff(hotel.id, undefined, form({ email: guest.email }))).toEqual({ error: "Hotel not found." });
    await loginAs(await makeUser({ role: "admin" }));
    expect((await addHotelStaff(hotel.id, undefined, form({ email: guest.email })))?.ok).toBeTruthy();
    const added = await prisma.hotelStaff.findFirst({ where: { userId: guest.id } });
    expect(await removeHotelStaff(added!.id)).toBeUndefined();
    expect(await removeHotelStaff("missing")).toEqual({ error: "Not found." });
  });
});
