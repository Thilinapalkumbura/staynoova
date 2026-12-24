import { beforeEach, describe, expect, it } from "vitest";
import {
  adminCreateBooking,
  adminCreateUser,
  adminDeleteBooking,
  adminDeleteUser,
  adminSendPasswordLink,
  adminSetBookingStatus,
  adminSetRole,
  deleteCountry,
  deleteTour,
  saveCountry,
  saveTour,
  sendTestEmail,
  setTourRequestStatus,
} from "@/actions/admin";
import { addBlock, addRate, deleteBlock, deleteHotel, deleteRate, deleteRoom, saveHotel, saveRoom } from "@/actions/hotels";
import { prisma } from "@/lib/db";
import { day, emails, form, loginAs, makeBooking, makeCountry, makeHotel, makeUser, resetDb, tokenFromEmail, ymd } from "../helpers/db";
import { expectRedirect, flushAfter, NotFoundError } from "../helpers/next";

beforeEach(resetDb);

const hotelForm = (countryId: string, extra: Record<string, string> = {}) =>
  form({
    title: "Tea Hills Boutique",
    description: "A small boutique hotel among the tea estates.",
    countryId,
    city: "Ella",
    category: "Boutique",
    stars: "4",
    address: "",
    checkInTime: "14:00",
    checkOutTime: "11:00",
    cancellationPolicy: "flexible",
    images: "https://example.com/h.jpg",
    ...extra,
  });
const roomForm = (extra: Record<string, string> = {}) =>
  form({ name: "Garden Double", description: "", beds: "1 queen", pricePerNight: "80", capacity: "2", quantity: "3", images: "", ...extra });

describe("hosts manage their hotels", () => {
  it("lets any user list a hotel (they become its host) but not choose another host", async () => {
    const user = await makeUser();
    const other = await makeUser();
    const country = await makeCountry();
    await loginAs(user);
    const url = await expectRedirect(saveHotel("host", null, undefined, hotelForm(country.id, { hostId: other.id })));
    const hotel = await prisma.listing.findFirstOrThrow();
    expect(url).toBe(`/host/hotels/${hotel.id}?created=1#rooms`);
    expect(hotel.hostId).toBe(user.id);
  });

  it("validates the country and fields", async () => {
    await loginAs(await makeUser());
    const r = await saveHotel("host", null, undefined, hotelForm("no-such-country", { title: "" }));
    expect(Object.keys(r!.fieldErrors!)).toEqual(expect.arrayContaining(["countryId", "title"]));
  });

  it("only lets the owner (or an admin) edit, and only admins reassign the host", async () => {
    const owner = await makeUser();
    const hotel = await makeHotel({ hostId: owner.id });
    const other = await makeUser();
    await loginAs(other);
    expect((await saveHotel("host", hotel.id, undefined, hotelForm(hotel.countryId)))!.error).toBe("Hotel not found.");

    const admin = await makeUser({ role: "admin" });
    await loginAs(admin);
    await expectRedirect(saveHotel("admin", hotel.id, undefined, hotelForm(hotel.countryId, { hostId: other.id, latitude: "6.9", longitude: "79.8" })));
    expect(await prisma.listing.findUniqueOrThrow({ where: { id: hotel.id } })).toMatchObject({ hostId: other.id, latitude: 6.9, longitude: 79.8 });
  });

  it("adds, edits and deletes room types; refuses deleting rooms with upcoming bookings", async () => {
    const owner = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: owner.id });
    await loginAs(owner);
    expect((await saveRoom(hotel.id, null, undefined, roomForm()))!.ok).toBe("Room added.");
    const room = await prisma.room.findFirstOrThrow({ where: { name: "Garden Double" } });
    expect((await saveRoom(hotel.id, room.id, undefined, roomForm({ pricePerNight: "95" })))!.ok).toBe("Room saved.");
    expect((await prisma.room.findUniqueOrThrow({ where: { id: room.id } })).pricePerNight).toBe(95);
    expect((await saveRoom(hotel.id, null, undefined, roomForm({ name: "" })))!.fieldErrors!.name).toBeTruthy();

    await makeBooking({ hotel: { id: hotel.id, rooms: [room] }, userId: guest.id, from: 10, nights: 2 });
    expect((await deleteRoom(room.id))!.error).toMatch(/upcoming booking/);
    expect(await deleteRoom(hotel.rooms[0].id)).toBeUndefined();

    await loginAs(await makeUser());
    expect((await saveRoom(hotel.id, null, undefined, roomForm()))!.error).toBe("Hotel not found.");
  });

  it("manages seasonal prices and blocked dates", async () => {
    const owner = await makeUser();
    const hotel = await makeHotel({ hostId: owner.id, quantity: 3 });
    const roomId = hotel.rooms[0].id;
    await loginAs(owner);
    expect((await addRate(roomId, undefined, form({ startDate: ymd(20), endDate: ymd(10), pricePerNight: "150" })))!.error).toMatch(/after the start/);
    expect((await addRate(roomId, undefined, form({ startDate: ymd(10), endDate: ymd(20), pricePerNight: "150", label: "Peak" })))!.ok).toBeTruthy();
    expect((await addBlock(roomId, undefined, form({ startDate: ymd(5), endDate: ymd(7), rooms: "4" })))!.error).toMatch(/only has 3/);
    expect((await addBlock(roomId, undefined, form({ startDate: ymd(5), endDate: ymd(7), rooms: "2", note: "Paint" })))!.ok).toBeTruthy();

    const rate = await prisma.roomRate.findFirstOrThrow();
    const block = await prisma.roomBlock.findFirstOrThrow();
    await loginAs(await makeUser());
    expect((await deleteRate(rate.id))!.error).toBe("Not found.");
    expect((await addBlock(roomId, undefined, form({ startDate: ymd(5), endDate: ymd(7), rooms: "1" })))!.error).toBe("Room not found.");
    await loginAs(owner);
    expect(await deleteRate(rate.id)).toBeUndefined();
    expect(await deleteBlock(block.id)).toBeUndefined();
    expect(await prisma.roomRate.count()).toBe(0);
  });

  it("only deletes hotels without upcoming bookings", async () => {
    const owner = await makeUser();
    const guest = await makeUser();
    const busy = await makeHotel({ hostId: owner.id });
    const quiet = await makeHotel({ hostId: owner.id });
    await makeBooking({ hotel: busy, userId: guest.id, from: 5, nights: 2, status: "pending" });
    await makeBooking({ hotel: quiet, userId: guest.id, from: -10, nights: 2 });
    await loginAs(owner);
    expect((await deleteHotel("host", busy.id))!.error).toMatch(/upcoming booking/);
    expect(await expectRedirect(deleteHotel("host", quiet.id))).toBe("/host");
    expect(await prisma.listing.count()).toBe(1);
  });
});

describe("admin access", () => {
  it("rejects non-admins on every admin action", async () => {
    await loginAs(await makeUser());
    const calls = [
      () => saveCountry(null, undefined, form({ name: "X" })),
      () => deleteTour("x"),
      () => adminCreateUser(undefined, form({})),
      () => adminSetRole("x", "admin"),
      () => sendTestEmail(),
      () => adminDeleteBooking("x"),
    ];
    for (const call of calls) await expect(call()).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("admin: countries and tours", () => {
  it("creates, renames and deletes countries; protects countries in use", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    expect((await saveCountry(null, undefined, form({ name: "Sri Lanka", description: "Island", images: "" })))!.ok).toMatch(/added/);
    expect((await saveCountry(null, undefined, form({ name: "sri lanka", description: "", images: "" })))!.error).toMatch(/already exists/);
    const c = await prisma.country.findFirstOrThrow();
    expect(c.slug).toBe("sri-lanka");
    await saveCountry(c.id, undefined, form({ name: "Sri Lanka", description: "Updated", images: "https://example.com/c.jpg" }));
    expect((await prisma.country.findUniqueOrThrow({ where: { id: c.id } })).image).toBe("https://example.com/c.jpg");

    await makeHotel({ hostId: (await makeUser()).id, countryId: c.id });
    expect((await deleteCountry(c.id))!.error).toMatch(/Move or delete/);
    const empty = await makeCountry("Empty Land");
    expect(await deleteCountry(empty.id)).toBeUndefined();
  });

  it("saves tours with days, unique slugs and only real hotels", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const country = await makeCountry("Japan");
    const hotel = await makeHotel({ hostId: (await makeUser()).id, countryId: country.id });
    const tour = (extra: Record<string, string | string[]> = {}) =>
      form({
        title: "Tokyo Highlights",
        countryId: country.id,
        summary: "Three days in Tokyo",
        description: "Temples, food and neon in three days.",
        pricePerPerson: "900",
        maxGroupSize: "8",
        images: "https://example.com/t.jpg",
        published: "on",
        dayTitle: ["Arrive", "Explore"],
        dayDescription: ["", ""],
        dayCity: ["Tokyo", "Tokyo"],
        dayHotel: [hotel.id, "fake-hotel"],
        ...extra,
      });
    expect(await expectRedirect(saveTour(null, undefined, tour()))).toBe("/admin/tours");
    await expectRedirect(saveTour(null, undefined, tour()));
    const tours = await prisma.itinerary.findMany({ include: { days: { orderBy: { day: "asc" } } }, orderBy: { createdAt: "asc" } });
    expect(tours.map((t) => t.slug)).toEqual(["tokyo-highlights", "tokyo-highlights-2"]);
    expect(tours[0].days.map((d) => d.listingId)).toEqual([hotel.id, null]);

    // Editing replaces the days.
    await expectRedirect(saveTour(tours[0].id, undefined, tour({ dayTitle: ["Only day"], dayDescription: [""], dayCity: [""], dayHotel: [""] })));
    expect(await prisma.itineraryDay.count({ where: { itineraryId: tours[0].id } })).toBe(1);

    expect((await saveTour(null, undefined, tour({ countryId: "" })))!.fieldErrors!.countryId).toBeTruthy();
    expect(await deleteTour(tours[1].id)).toBeUndefined();
  });

  it("confirms, declines and reopens tour requests with emails", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const country = await makeCountry();
    const it_ = await prisma.itinerary.create({
      data: { title: "T", slug: "t", countryId: country.id, summary: "s", description: "d", pricePerPerson: 100, images: "[]" },
    });
    const customer = await makeUser({ email: "c@test.local" });
    const r = await prisma.tourBooking.create({ data: { itineraryId: it_.id, userId: customer.id, startDate: day(30), travelers: 2, totalPrice: 200 } });
    for (const status of ["confirmed", "rejected", "pending"] as const) expect(await setTourRequestStatus(r.id, status)).toBeUndefined();
    await flushAfter();
    expect((await emails()).map((e) => e.subject.split(":")[0])).toEqual(["Tour confirmed", "Tour request declined"]);
    expect((await setTourRequestStatus("missing", "confirmed"))!.error).toMatch(/not found/);
  });
});

describe("admin: bookings", () => {
  it("creates confirmed bookings for guests without overbooking", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const guest = await makeUser({ email: "phone@test.local" });
    const hotel = await makeHotel({ hostId: (await makeUser()).id, quantity: 1 });
    const make = (from: number, to: number, guests = 2) =>
      adminCreateBooking(undefined, form({ userId: guest.id, roomId: hotel.rooms[0].id, checkIn: ymd(from), checkOut: ymd(to), rooms: "1", guests: String(guests) }));
    expect((await make(10, 12))!.ok).toMatch(/Booking created/);
    expect((await make(11, 13))!.error).toMatch(/Not enough rooms/);
    expect((await make(20, 22, 3))!.error).toMatch(/fit up to 2/);
    expect(await prisma.booking.findFirstOrThrow()).toMatchObject({ status: "confirmed", totalPrice: 200 });
    await flushAfter();
    expect((await emails())[0]).toMatchObject({ to: "phone@test.local", subject: expect.stringMatching(/^Confirmed/) });
  });

  it("restores closed bookings only if the rooms are still free, and deletes records", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: (await makeUser()).id, quantity: 1 });
    const cancelled = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "cancelled" });
    expect(await adminSetBookingStatus(cancelled.id, "confirmed")).toBeUndefined();

    const declined = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "rejected" });
    expect((await adminSetBookingStatus(declined.id, "confirmed"))!.error).toMatch(/now taken/);

    // Reopening as pending gives a fresh expiry.
    await adminSetBookingStatus(cancelled.id, "cancelled");
    await adminSetBookingStatus(declined.id, "pending");
    const reopened = await prisma.booking.findUniqueOrThrow({ where: { id: declined.id } });
    expect(reopened.status).toBe("pending");
    expect(reopened.expiresAt!.getTime()).toBeGreaterThan(Date.now());

    expect(await adminDeleteBooking(declined.id)).toBeUndefined();
    expect(await prisma.booking.count()).toBe(1);
  });
});

describe("admin: users", () => {
  it("creates users with a password, or invites them by email", async () => {
    const admin = await makeUser({ role: "admin", name: "Boss" });
    await loginAs(admin);
    expect((await adminCreateUser(undefined, form({ name: "Maya", email: "maya@test.local", role: "admin", password: "secret123" })))!.ok).toMatch(/can log in now/);
    expect(await prisma.user.findUniqueOrThrow({ where: { email: "maya@test.local" } })).toMatchObject({ role: "admin", emailVerified: expect.any(Date) });

    expect((await adminCreateUser(undefined, form({ name: "Ravi", email: "ravi@test.local", role: "user", password: "" })))!.ok).toMatch(/invitation/);
    const ravi = await prisma.user.findUniqueOrThrow({ where: { email: "ravi@test.local" } });
    expect(ravi).toMatchObject({ passwordHash: null, emailVerified: null });
    await flushAfter();
    const invite = (await emails())[0];
    expect(invite).toMatchObject({ to: "ravi@test.local", subject: "You're invited to Staynoova" });
    expect(invite.text).toContain("Boss created a Staynoova account");

    // The invite link works on the password page.
    const { resetPassword } = await import("@/actions/auth");
    await expectRedirect(resetPassword(undefined, form({ token: tokenFromEmail(invite.text), password: "ravipass1", confirm: "ravipass1" })));
    expect((await prisma.user.findUniqueOrThrow({ where: { id: ravi.id } })).emailVerified).not.toBeNull();
  });

  it("validates new users and rejects duplicates", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const bad = await adminCreateUser(undefined, form({ name: "A", email: "bad", role: "owner", password: "123" }));
    expect(Object.keys(bad!.fieldErrors!).sort()).toEqual(["email", "name", "password", "role"]);
    await makeUser({ email: "dup@test.local" });
    expect((await adminCreateUser(undefined, form({ name: "Dup", email: "dup@test.local", role: "user", password: "" })))!.fieldErrors!.email).toBeTruthy();
  });

  it("changes roles, sends password links and deletes users — but never itself", async () => {
    const admin = await makeUser({ role: "admin" });
    const user = await makeUser({ email: "u@test.local" });
    await loginAs(admin);
    expect((await adminSetRole(admin.id, "user"))!.error).toMatch(/your own role/);
    expect((await adminDeleteUser(admin.id))!.error).toMatch(/your own account/);
    expect(await adminSetRole(user.id, "admin")).toBeUndefined();
    expect((await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).role).toBe("admin");
    expect(await adminSendPasswordLink(user.id)).toBeUndefined();
    await flushAfter();
    expect((await emails())[0]).toMatchObject({ to: "u@test.local", subject: "Reset your Staynoova password" });
    expect(await adminDeleteUser(user.id)).toBeUndefined();
    expect(await prisma.user.count()).toBe(1);
  });

  it("sends a test email to the signed-in admin", async () => {
    await loginAs(await makeUser({ role: "admin", email: "boss@test.local" }));
    expect((await sendTestEmail())!.ok).toMatch(/only logged/);
    expect((await emails())[0]).toMatchObject({ to: "boss@test.local", status: "logged" });
  });
});
