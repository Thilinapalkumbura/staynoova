import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminDeleteReview, deleteTourRequest } from "@/actions/admin";
import { getCurrency, priceFormatter } from "@/lib/currency-server";
import { prisma } from "@/lib/db";
import { fetchProfile } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";
import { UPLOAD_DIR } from "@/lib/uploads";
import { day, loginAs, makeCountry, makeHotel, makeUser, resetDb } from "../helpers/db";
import { cookieJar, expectRedirect } from "../helpers/next";

beforeEach(resetDb);
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

/** A fetch stub that answers by URL. */
function fakeFetch(routes: Record<string, unknown>) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input);
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) throw new Error(`unexpected fetch ${url}`);
    return new Response(JSON.stringify(routes[key]), { status: 200, headers: { "content-type": "application/json" } });
  });
}

describe("OAuth providers", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "gid");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "gsecret");
    vi.stubEnv("FACEBOOK_CLIENT_ID", "fid");
    vi.stubEnv("FACEBOOK_CLIENT_SECRET", "fsecret");
  });

  it("starts Google sign-in with state + PKCE cookies and the right redirect URI", async () => {
    const { GET } = await import("@/app/auth/[provider]/route");
    const req = { nextUrl: new URL("http://test.local/auth/google?next=/trips") } as never;
    const url = new URL(await expectRedirect(GET(req, { params: Promise.resolve({ provider: "google" }) })));
    expect(url.host).toBe("accounts.google.com");
    expect(url.searchParams.get("client_id")).toBe("gid");
    expect(url.searchParams.get("redirect_uri")).toBe("http://test.local/auth/google/callback");
    expect(url.searchParams.get("state")).toBe(cookieJar.get("oauth_state"));
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
    expect(cookieJar.get("oauth_next")).toBe("/trips");
  });

  it("never stores an off-site 'next' URL", async () => {
    const { GET } = await import("@/app/auth/[provider]/route");
    const req = { nextUrl: new URL("http://test.local/auth/facebook?next=//evil.com") } as never;
    const url = new URL(await expectRedirect(GET(req, { params: Promise.resolve({ provider: "facebook" }) })));
    expect(url.host).toBe("www.facebook.com");
    expect(cookieJar.get("oauth_next")).toBe("/");
  });

  it("reads the Google profile with the access token", async () => {
    vi.stubGlobal(
      "fetch",
      fakeFetch({
        "oauth2.googleapis.com/token": { access_token: "at", token_type: "Bearer", expires_in: 3600 },
        "openidconnect.googleapis.com/v1/userinfo": { sub: "g1", email: "Pat@Gmail.com", email_verified: true, name: "Pat" },
      }),
    );
    expect(await fetchProfile("google", "code", "verifier")).toEqual({ id: "g1", email: "pat@gmail.com", emailVerified: true, name: "Pat" });
  });

  it("reads the Facebook profile; no email means not verified", async () => {
    vi.stubGlobal(
      "fetch",
      fakeFetch({
        "oauth/access_token": { access_token: "at", token_type: "bearer", expires_in: 3600 },
        "graph.facebook.com/v19.0/me": { id: "f1", name: "Fay" },
      }),
    );
    expect(await fetchProfile("facebook", "code", "")).toEqual({ id: "f1", email: null, emailVerified: false, name: "Fay" });
  });
});

describe("sessions", () => {
  it("ignores tampered or foreign session cookies", async () => {
    const u = await makeUser();
    await loginAs(u);
    const token = cookieJar.get("session")!;
    cookieJar.set("session", token.slice(0, -2) + (token.endsWith("A") ? "BB" : "AA"));
    expect(await getCurrentUser()).toBeNull();
    cookieJar.set("session", "not-a-jwt");
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("currency cookie", () => {
  it("formats prices in the visitor's currency, defaulting to USD", async () => {
    expect(await getCurrency()).toBe("USD");
    cookieJar.set("currency", "EUR");
    expect((await priceFormatter())(100)).toBe("€92");
    cookieJar.set("currency", "DOGE");
    expect(await getCurrency()).toBe("USD");
  });
});

describe("serving uploaded photos", () => {
  it("returns the file with its image type", async () => {
    const name = "11111111-2222-3333-4444-555555555555.png";
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(path.join(UPLOAD_DIR, name), Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    try {
      const { GET } = await import("@/app/uploads/[file]/route");
      const res = await GET(new Request("http://test.local"), { params: Promise.resolve({ file: name }) });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("image/png");
      expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    } finally {
      await rm(path.join(UPLOAD_DIR, name), { force: true });
    }
  });
});

describe("admin deletes", () => {
  it("deletes tour requests and reviews", async () => {
    await loginAs(await makeUser({ role: "admin" }));
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: (await makeUser()).id });
    const review = await prisma.review.create({ data: { listingId: hotel.id, userId: guest.id, rating: 1, comment: "Spam spam spam" } });
    const country = await makeCountry();
    const tour = await prisma.itinerary.create({
      data: { title: "T", slug: "t-del", countryId: country.id, summary: "s", description: "d", pricePerPerson: 1, images: "[]" },
    });
    const req = await prisma.tourBooking.create({ data: { itineraryId: tour.id, userId: guest.id, startDate: day(9), travelers: 1, totalPrice: 1 } });
    expect(await adminDeleteReview(review.id)).toBeUndefined();
    expect(await deleteTourRequest(req.id)).toBeUndefined();
    expect(await prisma.review.count()).toBe(0);
    expect(await prisma.tourBooking.count()).toBe(0);
  });
});
