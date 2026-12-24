import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { expireStaleRequests } from "@/lib/housekeeping";
import { canReview, roomAvailability } from "@/lib/listings";
import { findHotels, parseSearch } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";
import { consumeToken, createToken, peekToken } from "@/lib/tokens";
import { day, emails, loginAs, logout, makeBooking, makeHotel, makeUser, resetDb, ymd } from "../helpers/db";

beforeEach(resetDb);

describe("sessions", () => {
  it("signs a user in and out with the session cookie", async () => {
    const u = await makeUser({ name: "Ana" });
    expect(await getCurrentUser()).toBeNull();
    await loginAs(u);
    expect((await getCurrentUser())?.name).toBe("Ana");
    logout();
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("roomAvailability", () => {
  it("counts rooms night by night", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id, quantity: 3 });
    const room = hotel.rooms[0];
    // Two short bookings that don't overlap each other inside a long range.
    await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2 });
    await makeBooking({ hotel, userId: guest.id, from: 14, nights: 2 });
    const free = await roomAvailability(prisma, [room], day(10), day(16));
    expect(free.get(room.id)).toBe(2); // peak is 1 room on any night, not 2
  });

  it("treats the checkout day as free, ignores closed bookings, and counts pending requests", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id, quantity: 2 });
    const room = hotel.rooms[0];
    await makeBooking({ hotel, userId: guest.id, from: 5, nights: 2 }); // leaves on day 7
    await makeBooking({ hotel, userId: guest.id, from: 5, nights: 2, status: "cancelled" });
    await makeBooking({ hotel, userId: guest.id, from: 5, nights: 2, status: "expired" });
    await makeBooking({ hotel, userId: guest.id, from: 5, nights: 2, status: "pending" });
    expect((await roomAvailability(prisma, [room], day(5), day(7))).get(room.id)).toBe(0);
    expect((await roomAvailability(prisma, [room], day(7), day(9))).get(room.id)).toBe(2);
  });

  it("subtracts blocked rooms and can exclude one booking", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id, quantity: 3 });
    const room = hotel.rooms[0];
    await prisma.roomBlock.create({ data: { roomId: room.id, startDate: day(20), endDate: day(22), rooms: 2 } });
    const b = await makeBooking({ hotel, userId: guest.id, from: 21, nights: 1 });
    expect((await roomAvailability(prisma, [room], day(20), day(23))).get(room.id)).toBe(0);
    expect((await roomAvailability(prisma, [room], day(20), day(23), b.id)).get(room.id)).toBe(1);
  });
});

describe("one-time tokens", () => {
  it("can be used once, by type, and only the newest link works", async () => {
    const u = await makeUser();
    const old = await createToken(u.id, "reset");
    const raw = await createToken(u.id, "reset");
    expect(await consumeToken(old, "reset")).toBeNull();
    expect(await peekToken(raw, "reset")).toBe(true);
    expect(await consumeToken(raw, "verify")).toBeNull();
    expect(await consumeToken(raw, ["verify", "reset"])).toBe(u.id);
    expect(await consumeToken(raw, "reset")).toBeNull();
    expect(await peekToken(raw, "reset")).toBe(false);
  });

  it("stores only a hash and rejects expired or junk tokens", async () => {
    const u = await makeUser();
    const raw = await createToken(u.id, "verify");
    const row = await prisma.authToken.findFirstOrThrow({ where: { userId: u.id } });
    expect(row.tokenHash).not.toContain(raw);
    await prisma.authToken.update({ where: { id: row.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await consumeToken(raw, "verify")).toBeNull();
    expect(await consumeToken("", "verify")).toBeNull();
    expect(await consumeToken("x".repeat(500), "verify")).toBeNull();
  });

  it("gives invites 7 days and resets 1 hour", async () => {
    const u = await makeUser();
    await createToken(u.id, "invite");
    await createToken(u.id, "reset");
    const rows = await prisma.authToken.findMany({ where: { userId: u.id } });
    const hours = (t: string) => (rows.find((r) => r.type === t)!.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours("invite")).toBeGreaterThan(167);
    expect(hours("reset")).toBeLessThanOrEqual(1);
  });
});

describe("request expiry", () => {
  it("expires overdue pending requests, frees the rooms and emails both sides", async () => {
    const host = await makeUser({ email: "host@test.local" });
    const guest = await makeUser({ email: "guest@test.local" });
    const hotel = await makeHotel({ hostId: host.id, quantity: 1 });
    const overdue = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending", expiresAt: new Date(Date.now() - 60_000) });
    const fresh = await makeBooking({ hotel, userId: guest.id, from: 20, nights: 2, status: "pending", expiresAt: new Date(Date.now() + 3_600_000) });

    await expireStaleRequests(true);

    expect((await prisma.booking.findUniqueOrThrow({ where: { id: overdue.id } })).status).toBe("expired");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: fresh.id } })).status).toBe("pending");
    expect((await roomAvailability(prisma, hotel.rooms, day(10), day(12))).get(hotel.rooms[0].id)).toBe(1);
    expect((await emails()).map((e) => `${e.to}: ${e.subject.split(":")[0]}`).sort()).toEqual([
      "guest@test.local: Request expired",
      "host@test.local: Request expired",
    ]);
  });
});

describe("email", () => {
  it("logs emails when SMTP isn't configured and escapes HTML", async () => {
    await sendEmail("a@test.local", { subject: "Hi", heading: "<b>Hello</b>", lines: ['5 > 3 & "quotes"'], cta: { label: "Go", path: "/x?a=1&b=2" } });
    const [e] = await emails();
    expect(e.status).toBe("logged");
    expect(e.html).toContain("&lt;b&gt;Hello&lt;/b&gt;");
    expect(e.html).toContain("5 &gt; 3 &amp; &quot;quotes&quot;");
    expect(e.html).toContain('href="http://test.local/x?a=1&amp;b=2"');
    expect(e.text).toContain("Go: http://test.local/x?a=1&b=2");
  });

  it("sends through SMTP when configured, and records failures without throwing", async () => {
    vi.resetModules();
    vi.stubEnv("SMTP_HOST", "smtp.test.local");
    const sendMail = vi.fn().mockResolvedValueOnce({}).mockRejectedValueOnce(new Error("mailbox full"));
    vi.doMock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail }) } }));
    const fresh = await import("@/lib/email");
    await fresh.sendEmail("ok@test.local", { subject: "One", heading: "h", lines: [] });
    await fresh.sendEmail("bad@test.local", { subject: "Two", heading: "h", lines: [] });
    const rows = await emails();
    expect(rows.map((r) => [r.to, r.status, r.error])).toEqual([
      ["ok@test.local", "sent", ""],
      ["bad@test.local", "failed", "mailbox full"],
    ]);
    vi.doUnmock("nodemailer");
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it.each([
    ["", { port: 587, secure: false, requireTLS: true }],
    ["587", { port: 587, secure: false, requireTLS: true }],
    ["465", { port: 465, secure: true, requireTLS: false }],
    ["1025", { port: 1025, secure: false, requireTLS: false }],
  ])("SMTP_PORT=%j connects with the right encryption", async (port, expected) => {
    vi.resetModules();
    vi.stubEnv("SMTP_HOST", "smtp.test.local");
    vi.stubEnv("SMTP_PORT", port);
    const createTransport = vi.fn(() => ({ sendMail: vi.fn().mockResolvedValue({}) }));
    vi.doMock("nodemailer", () => ({ default: { createTransport } }));
    const fresh = await import("@/lib/email");
    await fresh.sendEmail("tls@test.local", { subject: "TLS", heading: "h", lines: [] });
    expect(createTransport).toHaveBeenCalledWith(expect.objectContaining({ host: "smtp.test.local", ...expected }));
    vi.doUnmock("nodemailer");
    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

describe("reviews eligibility", () => {
  it("allows one review after a completed confirmed stay", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    expect(await canReview(guest.id, hotel.id)).toBe(false);
    await makeBooking({ hotel, userId: guest.id, from: -5, nights: 2, status: "cancelled" });
    expect(await canReview(guest.id, hotel.id)).toBe(false);
    await makeBooking({ hotel, userId: guest.id, from: -5, nights: 2 });
    expect(await canReview(guest.id, hotel.id)).toBe(true);
    await prisma.review.create({ data: { listingId: hotel.id, userId: guest.id, rating: 5, comment: "Lovely!" } });
    expect(await canReview(guest.id, hotel.id)).toBe(false);
  });
});

describe("findHotels", () => {
  it("filters by text, country, stars, price, amenities, guests and availability", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const cheap = await makeHotel({ hostId: host.id, price: 50, quantity: 1, city: "Kandy" });
    const pricey = await makeHotel({ hostId: host.id, price: 300, quantity: 2, city: "Galle" });
    await makeHotel({ hostId: host.id, quantity: 0, city: "Empty" }); // no free rooms ever
    await prisma.listing.update({ where: { id: pricey.id }, data: { stars: 5, amenities: JSON.stringify(["Spa"]) } });

    const ids = async (sp: Record<string, string>) => (await findHotels(parseSearch(sp))).map((r) => r.hotel.id).sort();

    expect(await ids({ q: "kandy" })).toEqual([cheap.id]);
    expect(await ids({ country: cheap.country.slug })).toEqual([cheap.id]);
    expect(await ids({ stars: "5" })).toEqual([pricey.id]);
    expect(await ids({ maxPrice: "60" })).toEqual([cheap.id]);
    expect(await ids({ amenities: "Spa" })).toEqual([pricey.id]);
    expect(await ids({ guests: "3" })).toEqual([pricey.id]); // 2 rooms × 2 guests

    // Book out the cheap hotel's only room → hidden for those dates.
    await makeBooking({ hotel: cheap, userId: guest.id, from: 30, nights: 3 });
    expect(await ids({ checkIn: ymd(31), checkOut: ymd(32), q: "kandy" })).toEqual([]);
    expect(await ids({ checkIn: ymd(33), checkOut: ymd(34), q: "kandy" })).toEqual([cheap.id]);

    const sorted = await findHotels(parseSearch({ sort: "price_desc" }));
    expect(sorted[0].fromPrice).toBe(300);
  });
});
