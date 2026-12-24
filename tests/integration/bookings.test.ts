import { beforeEach, describe, expect, it } from "vitest";
import { cancelBooking, requestBooking, respondToBooking } from "@/actions/bookings";
import { cancelTour, requestTour } from "@/actions/tours";
import { prisma } from "@/lib/db";
import { day, emails, form, loginAs, makeBooking, makeHotel, makeUser, resetDb, ymd } from "../helpers/db";
import { expectRedirect, flushAfter } from "../helpers/next";

beforeEach(resetDb);

async function setup(opts: { quantity?: number; policy?: string } = {}) {
  const host = await makeUser({ email: "host@test.local" });
  const guest = await makeUser({ email: "guest@test.local" });
  const hotel = await makeHotel({ hostId: host.id, quantity: opts.quantity ?? 2, policy: opts.policy });
  return { host, guest, hotel, room: hotel.rooms[0] };
}

const request = (roomId: string, from: number, to: number, rooms = 1, guests = 1) =>
  requestBooking(undefined, form({ roomId, checkIn: ymd(from), checkOut: ymd(to), rooms, guests }));

describe("requestBooking", () => {
  it("creates a pending request with an expiry, then emails guest and host", async () => {
    const { guest, room } = await setup();
    await loginAs(guest);
    const url = await expectRedirect(request(room.id, 10, 13));
    expect(url).toMatch(/^\/trips\/\w+\?requested=1$/);
    const b = await prisma.booking.findFirstOrThrow();
    expect(b).toMatchObject({ status: "pending", rooms: 1, totalPrice: 300 });
    const hours = (b.expiresAt!.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(47);
    expect(hours).toBeLessThanOrEqual(48);
    await flushAfter();
    expect((await emails()).map((e) => e.to).sort()).toEqual(["guest@test.local", "host@test.local"]);
  });

  it("uses seasonal prices for the nights they cover", async () => {
    const { guest, room } = await setup();
    await prisma.roomRate.create({ data: { roomId: room.id, startDate: day(11), endDate: day(13), pricePerNight: 250 } });
    await loginAs(guest);
    await expectRedirect(request(room.id, 10, 14, 2, 3)); // nights: 100, 250, 250, 100 → ×2 rooms
    expect((await prisma.booking.findFirstOrThrow()).totalPrice).toBe(1400);
  });

  it("sends signed-out visitors to log in and back to the hotel", async () => {
    const { room, hotel } = await setup();
    const url = await expectRedirect(request(room.id, 10, 12));
    expect(url).toContain("/login?next=");
    expect(decodeURIComponent(url)).toContain(`/hotels/${hotel.id}?checkIn=${ymd(10)}`);
  });

  it("requires a confirmed email", async () => {
    const { room } = await setup();
    await loginAs(await makeUser({ verified: false }));
    expect((await request(room.id, 10, 12))!.error).toMatch(/confirm your email/);
  });

  it("validates dates, rooms and guest capacity", async () => {
    const { guest, room } = await setup();
    await loginAs(guest);
    expect((await request(room.id, -3, -1))!.error).toMatch(/past/);
    expect((await request(room.id, 10, 10))!.error).toMatch(/after check-in/);
    expect((await request(room.id, 1, 70))!.error).toMatch(/60 nights/);
    expect((await request(room.id, 10, 12, 0))!.error).toMatch(/number of rooms/);
    expect((await request(room.id, 10, 12, 1, 3))!.error).toMatch(/fits up to 2 guests/);
    expect((await requestBooking(undefined, form({ roomId: room.id, checkIn: "", checkOut: "" })))!.error).toMatch(/dates/);
    expect((await request("missing-room", 10, 12))!.error).toMatch(/no longer available/);
  });

  it("doesn't let hosts book their own hotel", async () => {
    const { host, room } = await setup();
    await loginAs(host);
    expect((await request(room.id, 10, 12))!.error).toMatch(/your own hotel/);
  });

  it("never overbooks: pending requests hold rooms and sold-out dates are refused", async () => {
    const { guest, room } = await setup({ quantity: 2 });
    await loginAs(guest);
    await expectRedirect(request(room.id, 10, 13));
    expect((await request(room.id, 11, 12, 2))!.error).toMatch(/Only 1 room/);
    await expectRedirect(request(room.id, 12, 14));
    expect((await request(room.id, 12, 13))!.error).toMatch(/sold out/);
    await expectRedirect(request(room.id, 14, 15, 2, 4)); // checkout day of the others is free
  });

  it("respects blocked dates", async () => {
    const { guest, room } = await setup({ quantity: 1 });
    await prisma.roomBlock.create({ data: { roomId: room.id, startDate: day(20), endDate: day(25), rooms: 1 } });
    await loginAs(guest);
    expect((await request(room.id, 24, 26))!.error).toMatch(/sold out/);
  });

  it("is rate-limited per user", async () => {
    const { guest, room } = await setup({ quantity: 50 });
    await loginAs(guest);
    for (let i = 0; i < 10; i++) await expectRedirect(request(room.id, 10 + i, 11 + i));
    expect((await request(room.id, 40, 41))!.error).toMatch(/Too many/);
  });
});

describe("respondToBooking", () => {
  it("lets the host confirm or decline once, and emails the guest", async () => {
    const { host, guest, hotel } = await setup();
    const a = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending", expiresAt: new Date(Date.now() + 3_600_000) });
    const b = await makeBooking({ hotel, userId: guest.id, from: 20, nights: 2, status: "pending", expiresAt: new Date(Date.now() + 3_600_000) });
    await loginAs(host);
    expect(await respondToBooking(a.id, "confirmed")).toBeUndefined();
    expect(await respondToBooking(b.id, "rejected")).toBeUndefined();
    expect((await respondToBooking(a.id, "rejected"))!.error).toMatch(/already confirmed/);
    await flushAfter();
    expect((await emails()).map((e) => e.subject.split(":")[0]).sort()).toEqual(["Confirmed", "Request declined"]);
  });

  it("refuses guests and other hosts, but allows admins", async () => {
    const { guest, hotel } = await setup();
    const b = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending" });
    await loginAs(guest);
    expect((await respondToBooking(b.id, "confirmed"))!.error).toBe("Booking not found.");
    await loginAs(await makeUser());
    expect((await respondToBooking(b.id, "confirmed"))!.error).toBe("Booking not found.");
    await loginAs(await makeUser({ role: "admin" }));
    expect(await respondToBooking(b.id, "confirmed")).toBeUndefined();
  });

  it("can't confirm an expired request", async () => {
    const { host, guest, hotel } = await setup();
    const b = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending", expiresAt: new Date(Date.now() - 1000) });
    await loginAs(host);
    expect((await respondToBooking(b.id, "confirmed"))!.error).toMatch(/expired/);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe("expired");
  });
});

describe("cancelBooking", () => {
  it("lets the guest withdraw a pending request any time before check-in", async () => {
    const { guest, hotel } = await setup({ policy: "strict" });
    const b = await makeBooking({ hotel, userId: guest.id, from: 2, nights: 1, status: "pending" });
    await loginAs(guest);
    expect(await cancelBooking(b.id)).toBeUndefined();
    await flushAfter();
    expect((await emails())[0]).toMatchObject({ to: "host@test.local", subject: expect.stringMatching(/cancelled by guest/) });
  });

  it("applies the cancellation policy to guests but not to the host", async () => {
    const { host, guest, hotel } = await setup({ policy: "strict" });
    const late = await makeBooking({ hotel, userId: guest.id, from: 5, nights: 1 });
    const early = await makeBooking({ hotel, userId: guest.id, from: 30, nights: 1 });
    await loginAs(guest);
    expect((await cancelBooking(late.id))!.error).toMatch(/free cancellation period has passed/);
    expect(await cancelBooking(early.id)).toBeUndefined();
    await loginAs(host);
    expect(await cancelBooking(late.id)).toBeUndefined();
    await flushAfter();
    expect((await emails()).some((e) => e.to === "guest@test.local" && /cancelled/.test(e.subject))).toBe(true);
  });

  it("refuses stays that started, closed bookings and strangers", async () => {
    const { guest, hotel } = await setup();
    const started = await makeBooking({ hotel, userId: guest.id, from: -1, nights: 3 });
    const closed = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 1, status: "rejected" });
    const other = await makeBooking({ hotel, userId: guest.id, from: 20, nights: 1 });
    await loginAs(guest);
    expect((await cancelBooking(started.id))!.error).toMatch(/started/);
    expect((await cancelBooking(closed.id))!.error).toMatch(/already closed/);
    await loginAs(await makeUser());
    expect((await cancelBooking(other.id))!.error).toBe("Booking not found.");
  });
});

describe("tour requests", () => {
  async function tourSetup(departures: string[] = [], maxGroupSize = 10) {
    const country = await prisma.country.create({ data: { name: "Peru", slug: "peru" } });
    const tour = await prisma.itinerary.create({
      data: {
        title: "Inca Trail",
        slug: "inca-trail",
        countryId: country.id,
        summary: "Hike to Machu Picchu",
        description: "Four days on the classic trail.",
        pricePerPerson: 500,
        images: "[]",
        maxGroupSize,
        departures: JSON.stringify(departures),
        days: { create: [{ day: 1, title: "Start" }, { day: 2, title: "Pass" }].map((d) => ({ ...d, description: "" })) },
      },
    });
    const admin = await makeUser({ role: "admin", email: "admin@test.local" });
    const guest = await makeUser({ email: "guest@test.local" });
    return { tour, admin, guest };
  }
  const ask = (tourId: string, startDate: string, travelers: number, note = "") =>
    requestTour(tourId, undefined, form({ startDate, travelers, note }));

  it("creates a pending request, priced per person, and emails customer + admins", async () => {
    const { tour, guest } = await tourSetup();
    await loginAs(guest);
    expect(await expectRedirect(ask(tour.id, ymd(30), 3, "Vegetarian"))).toBe("/trips?tour=requested#tours");
    expect(await prisma.tourBooking.findFirstOrThrow()).toMatchObject({ status: "pending", travelers: 3, totalPrice: 1500, note: "Vegetarian" });
    await flushAfter();
    expect((await emails()).map((e) => e.to).sort()).toEqual(["admin@test.local", "guest@test.local"]);
  });

  it("validates date, travelers and publication", async () => {
    const { tour, guest } = await tourSetup();
    await loginAs(guest);
    expect((await ask(tour.id, ymd(0), 2))!.error).toMatch(/future/);
    expect((await ask(tour.id, ymd(10), 0))!.error).toMatch(/At least 1/);
    expect((await ask(tour.id, ymd(10), 25))!.error).toMatch(/Up to 20/);
    await prisma.itinerary.update({ where: { id: tour.id }, data: { published: false } });
    expect((await ask(tour.id, ymd(10), 2))!.error).toMatch(/no longer available/);
  });

  it("enforces fixed departures and group size per date", async () => {
    const { tour, guest } = await tourSetup([ymd(20), ymd(40)], 5);
    await loginAs(guest);
    expect((await ask(tour.id, ymd(21), 2))!.error).toMatch(/listed departure dates/);
    await expectRedirect(ask(tour.id, ymd(20), 4));
    expect((await ask(tour.id, ymd(20), 2))!.error).toMatch(/Only 1 place/);
    await expectRedirect(ask(tour.id, ymd(40), 5));
    expect((await ask(tour.id, ymd(40), 1))!.error).toMatch(/full/);
  });

  it("lets the customer cancel before the start and notifies admins", async () => {
    const { tour, guest } = await tourSetup();
    await loginAs(guest);
    await expectRedirect(ask(tour.id, ymd(30), 2));
    const r = await prisma.tourBooking.findFirstOrThrow();
    await flushAfter();
    await prisma.emailLog.deleteMany();
    expect(await cancelTour(r.id)).toBeUndefined();
    expect((await prisma.tourBooking.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("cancelled");
    expect((await cancelTour(r.id))!.error).toMatch(/already closed/);
    await flushAfter();
    expect((await emails()).map((e) => e.to)).toEqual(["admin@test.local"]);
    await loginAs(await makeUser());
    expect((await cancelTour(r.id))!.error).toBe("Request not found.");
  });
});
