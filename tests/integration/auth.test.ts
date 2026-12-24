import { beforeEach, describe, expect, it, vi } from "vitest";
import { login, logout, requestPasswordReset, resendVerification, resetPassword, signup } from "@/actions/auth";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { emails, form, loginAs, makeUser, PASSWORD, resetDb, tokenFromEmail } from "../helpers/db";
import { cookieJar, expectRedirect, flushAfter } from "../helpers/next";

beforeEach(resetDb);

describe("signup", () => {
  it("creates an unverified account, signs in, and sends welcome + confirmation emails", async () => {
    const url = await expectRedirect(signup(undefined, form({ name: "Nina", email: " NINA@Test.Local ", password: "password123", next: "/trips" })));
    expect(url).toBe("/trips");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "nina@test.local" } });
    expect(user.emailVerified).toBeNull();
    expect(user.passwordHash).not.toBe("password123");
    expect((await getCurrentUser())?.email).toBe("nina@test.local");
    await flushAfter();
    expect((await emails()).map((e) => e.subject)).toEqual(["Welcome to Staynoova", "Confirm your email address"]);
  });

  it("validates input and rejects duplicate emails", async () => {
    const bad = await signup(undefined, form({ name: "N", email: "nope", password: "short" }));
    expect(Object.keys(bad!.fieldErrors!)).toEqual(expect.arrayContaining(["name", "email", "password"]));
    await makeUser({ email: "taken@test.local" });
    const dup = await signup(undefined, form({ name: "Nina", email: "taken@test.local", password: "password123" }));
    expect(dup!.fieldErrors!.email![0]).toMatch(/already exists/);
  });

  it("never redirects to another site", async () => {
    for (const next of ["//evil.com", "https://evil.com", "/\\evil.com"]) {
      cookieJar.clear();
      const url = await expectRedirect(signup(undefined, form({ name: "Nina", email: `n${Math.random()}@test.local`, password: "password123", next })));
      expect(url).toBe("/");
    }
  });
});

describe("login", () => {
  it("logs in with the right password only", async () => {
    await makeUser({ email: "ana@test.local" });
    const wrong = await login(undefined, form({ email: "ana@test.local", password: "wrong" }));
    expect(wrong!.error).toBe("Incorrect email or password.");
    expect(await expectRedirect(login(undefined, form({ email: "ANA@test.local", password: PASSWORD, next: "/host" })))).toBe("/host");
    expect((await getCurrentUser())?.email).toBe("ana@test.local");
  });

  it("explains when an account only uses Google/Facebook", async () => {
    await makeUser({ email: "social@test.local", password: null });
    const r = await login(undefined, form({ email: "social@test.local", password: "anything" }));
    expect(r!.error).toMatch(/Google or Facebook/);
  });

  it("rate-limits repeated failures for one account", async () => {
    await makeUser({ email: "target@test.local" });
    const results = [];
    for (let i = 0; i < 10; i++) results.push((await login(undefined, form({ email: "target@test.local", password: "bad" })))!.error);
    expect(results.filter((e) => e?.startsWith("Too many")).length).toBe(2); // 8 allowed per 15 min
  });

  it("logs out", async () => {
    const u = await makeUser();
    await loginAs(u);
    expect(await expectRedirect(logout())).toBe("/");
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("email confirmation", () => {
  it("resends a confirmation link to unverified users only", async () => {
    const u = await makeUser({ verified: false });
    await loginAs(u);
    expect((await resendVerification())!.ok).toMatch(/sent a new link/);
    await flushAfter();
    expect((await emails())[0].subject).toBe("Confirm your email address");

    const v = await makeUser();
    await loginAs(v);
    expect((await resendVerification())!.ok).toMatch(/already confirmed/);
  });

  it("confirms the email via the link route", async () => {
    const u = await makeUser({ verified: false });
    await loginAs(u);
    await resendVerification();
    await flushAfter();
    const token = tokenFromEmail((await emails())[0].text);
    const { GET } = await import("@/app/verify-email/route");
    const req = (t: string) => ({ nextUrl: new URL(`http://test.local/verify-email?token=${encodeURIComponent(t)}`) }) as never;
    expect(await expectRedirect(GET(req(token)))).toBe("/?verified=1");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerified).not.toBeNull();
    expect(await expectRedirect(GET(req(token)))).toBe("/?verified=invalid");
  });
});

describe("password reset", () => {
  it("gives the same answer whether or not the account exists", async () => {
    await makeUser({ email: "real@test.local" });
    const a = await requestPasswordReset(undefined, form({ email: "real@test.local" }));
    const b = await requestPasswordReset(undefined, form({ email: "ghost@test.local" }));
    expect(a).toEqual(b);
    await flushAfter();
    expect((await emails()).map((e) => e.to)).toEqual(["real@test.local"]);
  });

  it("resets the password once with a valid link, confirms the email and signs in", async () => {
    const u = await makeUser({ email: "forgot@test.local", verified: false });
    await requestPasswordReset(undefined, form({ email: "forgot@test.local" }));
    await flushAfter();
    const token = tokenFromEmail((await emails())[0].text);

    const mismatch = await resetPassword(undefined, form({ token, password: "newpass123", confirm: "different" }));
    expect(mismatch!.fieldErrors!.confirm).toEqual(["Passwords don't match"]);

    expect(await expectRedirect(resetPassword(undefined, form({ token, password: "newpass123", confirm: "newpass123" })))).toBe("/?reset=1");
    expect((await getCurrentUser())?.id).toBe(u.id);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: u.id } })).emailVerified).not.toBeNull();

    const again = await resetPassword(undefined, form({ token, password: "another123", confirm: "another123" }));
    expect(again!.error).toMatch(/invalid or has expired/);
    expect(await login(undefined, form({ email: "forgot@test.local", password: PASSWORD }))).toMatchObject({ error: expect.any(String) });
    expect(await expectRedirect(login(undefined, form({ email: "forgot@test.local", password: "newpass123" })))).toBe("/");
  });

  it("limits reset emails per address", async () => {
    await makeUser({ email: "spam@test.local" });
    const r = [];
    for (let i = 0; i < 4; i++) r.push(await requestPasswordReset(undefined, form({ email: "spam@test.local" })));
    expect(r[3]!.error).toMatch(/Too many/);
  });
});

describe("Google / Facebook sign-in", () => {
  const profile = { id: "g-123", email: "social@test.local", emailVerified: true, name: "Sam Social" };

  async function callback(state = "s1", savedState = "s1", p: Partial<typeof profile> = {}) {
    vi.resetModules();
    vi.doMock("@/lib/oauth", async (orig) => ({
      ...(await orig<typeof import("@/lib/oauth")>()),
      providerEnabled: () => true,
      fetchProfile: vi.fn().mockResolvedValue({ ...profile, ...p }),
    }));
    const { GET } = await import("@/app/auth/[provider]/callback/route");
    cookieJar.set("oauth_state", savedState);
    cookieJar.set("oauth_verifier", "v");
    cookieJar.set("oauth_next", "/trips");
    const req = { nextUrl: new URL(`http://test.local/auth/google/callback?code=c&state=${state}`) } as never;
    const url = await expectRedirect(GET(req, { params: Promise.resolve({ provider: "google" }) }));
    vi.doUnmock("@/lib/oauth");
    return url;
  }

  it("rejects a callback whose state doesn't match (CSRF)", async () => {
    expect(await callback("attacker", "s1")).toBe("/login?error=oauth");
    expect(await prisma.user.count()).toBe(0);
  });

  it("creates a verified account on first sign-in and reuses it next time", async () => {
    expect(await callback()).toBe("/trips");
    const user = await prisma.user.findUniqueOrThrow({ where: { email: "social@test.local" }, include: { accounts: true } });
    expect(user).toMatchObject({ name: "Sam Social", passwordHash: null });
    expect(user.emailVerified).not.toBeNull();
    expect(user.accounts.map((a) => [a.provider, a.providerAccountId])).toEqual([["google", "g-123"]]);

    await callback();
    expect(await prisma.user.count()).toBe(1);
    expect(await prisma.account.count()).toBe(1);
  });

  it("links to an existing account with the same verified email", async () => {
    const existing = await makeUser({ email: "social@test.local", verified: false });
    await callback();
    const accounts = await prisma.account.findMany();
    expect(accounts.map((a) => a.userId)).toEqual([existing.id]);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: existing.id } })).emailVerified).not.toBeNull();
  });

  it("refuses accounts without a verified email", async () => {
    expect(await callback("s1", "s1", { emailVerified: false })).toBe("/login?error=email");
    expect(await callback("s1", "s1", { email: undefined, id: "fb-9" })).toBe("/login?error=email");
    expect(await prisma.user.count()).toBe(0);
  });

  it("does not start sign-in for a provider that isn't configured", async () => {
    const { GET } = await import("@/app/auth/[provider]/route");
    const req = { nextUrl: new URL("http://test.local/auth/google") } as never;
    expect(await expectRedirect(GET(req, { params: Promise.resolve({ provider: "google" }) }))).toBe("/login?error=provider");
    expect(await expectRedirect(GET(req, { params: Promise.resolve({ provider: "instagram" }) }))).toBe("/login?error=provider");
  });
});
