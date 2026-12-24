import { beforeEach, describe, expect, it, vi } from "vitest";
import { toggleFavorite } from "@/actions/favorites";
import { sendMessage } from "@/actions/messages";
import { createReview } from "@/actions/reviews";
import { prisma } from "@/lib/db";
import { emails, form, loginAs, makeBooking, makeHotel, makeUser, resetDb } from "../helpers/db";
import { flushAfter } from "../helpers/next";

beforeEach(resetDb);

describe("booking messages", () => {
  it("lets guest and host talk, emailing the other side", async () => {
    const host = await makeUser({ email: "host@test.local" });
    const guest = await makeUser({ email: "guest@test.local", name: "Gina" });
    const hotel = await makeHotel({ hostId: host.id });
    const b = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2 });

    await loginAs(guest);
    expect((await sendMessage(b.id, undefined, form({ body: "Is breakfast included?" })))!.ok).toBe("Sent");
    await loginAs(host);
    expect((await sendMessage(b.id, undefined, form({ body: "Yes, from 7 to 10." })))!.ok).toBe("Sent");
    await flushAfter();

    const msgs = await prisma.message.findMany({ orderBy: { createdAt: "asc" } });
    expect(msgs.map((m) => [m.senderId, m.body])).toEqual([
      [guest.id, "Is breakfast included?"],
      [host.id, "Yes, from 7 to 10."],
    ]);
    expect((await emails()).map((e) => e.to)).toEqual(["host@test.local", "guest@test.local"]);
    expect((await emails())[0].subject).toMatch(/New message from Gina/);
  });

  it("rejects outsiders, empty and overlong messages", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const b = await makeBooking({ hotel: await makeHotel({ hostId: host.id }), userId: guest.id, from: 10, nights: 1 });
    await loginAs(await makeUser());
    expect((await sendMessage(b.id, undefined, form({ body: "spam" })))!.error).toBe("Booking not found.");
    await loginAs(guest);
    expect((await sendMessage(b.id, undefined, form({ body: "   " })))!.error).toMatch(/Write a message/);
    expect((await sendMessage(b.id, undefined, form({ body: "x".repeat(2001) })))!.error).toMatch(/2000/);
  });
});

describe("reviews", () => {
  it("accepts one valid review after a completed stay", async () => {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    await loginAs(guest);
    expect((await createReview(hotel.id, undefined, form({ rating: "5", comment: "Wonderful stay!" })))!.error).toMatch(/after your stay/);

    await makeBooking({ hotel, userId: guest.id, from: -6, nights: 3 });
    expect((await createReview(hotel.id, undefined, form({ rating: "0", comment: "Wonderful stay!" })))!.error).toMatch(/rating/);
    expect((await createReview(hotel.id, undefined, form({ rating: "5", comment: "short" })))!.error).toMatch(/10 characters/);
    expect((await createReview(hotel.id, undefined, form({ rating: "5", comment: "Wonderful stay, great staff!" })))!.ok).toBe(true);
    expect((await createReview(hotel.id, undefined, form({ rating: "4", comment: "Writing a second review" })))!.error).toMatch(/once/);
  });
});

describe("favorites", () => {
  it("toggles a saved hotel for signed-in users only", async () => {
    const hotel = await makeHotel({ hostId: (await makeUser()).id });
    expect(await toggleFavorite(hotel.id)).toBeNull();
    await loginAs(await makeUser());
    expect(await toggleFavorite(hotel.id)).toEqual({ saved: true });
    expect(await toggleFavorite(hotel.id)).toEqual({ saved: false });
    expect(await toggleFavorite("missing")).toEqual({ saved: false });
    expect(await prisma.favorite.count()).toBe(0);
  });
});

describe("routes", () => {
  it("serves only generated upload names (no path traversal)", async () => {
    const { GET } = await import("@/app/uploads/[file]/route");
    const call = (file: string) => GET(new Request("http://test.local"), { params: Promise.resolve({ file }) });
    expect((await call("../.env")).status).toBe(404);
    expect((await call("..%2F.env")).status).toBe(404);
    expect((await call("00000000-0000-0000-0000-000000000000.png")).status).toBe(404); // valid name, no file
  });

  it("exports bookings as CSV for admins only, safe against spreadsheet formulas", async () => {
    const { GET } = await import("@/app/admin/reports/bookings.csv/route");
    const host = await makeUser({ email: "h@test.local" });
    const guest = await makeUser({ name: "=HYPERLINK(\"http://evil\")", email: "g@test.local" });
    await makeBooking({ hotel: await makeHotel({ hostId: host.id }), userId: guest.id, from: 5, nights: 2 });

    expect((await GET()).status).toBe(404);
    await loginAs(await makeUser());
    expect((await GET()).status).toBe(404);
    await loginAs(await makeUser({ role: "admin" }));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const csv = await res.text();
    expect(csv.split("\r\n")[0]).toContain('"Reference","Status"');
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(csv).toContain('"30"'); // 15% commission of 200
  });

  it("only lets signed-in users use address search", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify([{ display_name: "Kandy", lat: "7.29", lon: "80.63" }]))));
    const { GET } = await import("@/app/api/geocode/route");
    const req = { nextUrl: new URL("http://test.local/api/geocode?q=Kandy%20route%20test") } as never;
    expect((await GET(req)).status).toBe(401);
    await loginAs(await makeUser());
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ places: [{ name: "Kandy", lat: 7.29, lng: 80.63 }] });
    vi.unstubAllGlobals();
  });

  it("lists public pages in the sitemap and hides private areas from robots", async () => {
    const hotel = await makeHotel({ hostId: (await makeUser()).id });
    const sitemap = (await import("@/app/sitemap")).default;
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain(`http://test.local/hotels/${hotel.id}`);
    expect(urls).toContain(`http://test.local/destinations/${hotel.country.slug}`);
    const robots = (await import("@/app/robots")).default();
    expect(robots.rules).toMatchObject({ disallow: expect.arrayContaining(["/admin", "/host", "/trips"]) });
  });
});

describe("health check", () => {
  it("reports OK when the database answers", async () => {
    const { GET } = await import("@/app/api/health/route");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });
});
