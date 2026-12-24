import { beforeEach, describe, expect, it } from "vitest";
import bcrypt from "bcryptjs";
import { setTourRequestStatus, adminSetBookingStatus, adminSetRole } from "@/actions/admin";
import { login, resetPassword } from "@/actions/auth";
import { respondToBooking } from "@/actions/bookings";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";
import { createToken } from "@/lib/tokens";
import { SignJWT } from "jose";
import { form, loginAs, makeBooking, makeHotel, makeUser, resetDb } from "../helpers/db";
import { cookieJar, expectRedirect } from "../helpers/next";

// Security checks that span several modules: sessions, tampered action arguments, login timing.

beforeEach(resetDb);

const secret = () => new TextEncoder().encode(process.env.SESSION_SECRET);

describe("sessions end when the password changes", () => {
  it("a password reset signs out every other device but keeps the person who reset it signed in", async () => {
    const u = await makeUser();
    await loginAs(u);
    const otherDevice = cookieJar.get("session")!;
    expect((await getCurrentUser())?.id).toBe(u.id);

    const token = await createToken(u.id, "reset");
    cookieJar.clear(); // resetting from a signed-out browser (e.g. after a stolen password)
    await expectRedirect(resetPassword(undefined, form({ token, password: "newpass123", confirm: "newpass123" })));
    expect((await getCurrentUser())?.id).toBe(u.id); // the new session works

    cookieJar.set("session", otherDevice);
    expect(await getCurrentUser()).toBeNull(); // the old one doesn't
  });

  it("an admin changing a password elsewhere also ends old sessions", async () => {
    const u = await makeUser();
    await loginAs(u);
    await prisma.user.update({ where: { id: u.id }, data: { passwordHash: await bcrypt.hash("changed123", 4) } });
    expect(await getCurrentUser()).toBeNull();
  });

  it("refuses validly signed tokens that lack the password fingerprint", async () => {
    const u = await makeUser();
    const old = await new SignJWT({ sub: u.id }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(secret());
    cookieJar.set("session", old);
    expect(await getCurrentUser()).toBeNull();
  });

  it("never exposes the password hash on the current user", async () => {
    const u = await makeUser();
    await loginAs(u);
    expect(await getCurrentUser()).not.toHaveProperty("passwordHash");
  });

  it("a deleted user's session stops working", async () => {
    const u = await makeUser();
    await loginAs(u);
    await prisma.user.delete({ where: { id: u.id } });
    expect(await getCurrentUser()).toBeNull();
  });
});

describe("tampered action arguments are refused", () => {
  async function pendingBooking() {
    const host = await makeUser();
    const guest = await makeUser();
    const hotel = await makeHotel({ hostId: host.id });
    const booking = await makeBooking({ hotel, userId: guest.id, from: 10, nights: 2, status: "pending", expiresAt: new Date(Date.now() + 3_600_000) });
    return { host, guest, booking };
  }

  it("a host can only confirm or decline, not set any other status", async () => {
    const { host, booking } = await pendingBooking();
    await loginAs(host);
    for (const bad of ["cancelled", "expired", "pending", "completed", "x'; DROP TABLE", ""]) {
      // Simulates a direct call to the action with an edited bound argument.
      const res = await respondToBooking(booking.id, bad as "confirmed");
      expect(res?.error, bad).toBe("Invalid decision.");
    }
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("pending");
  });

  it("admins can't set made-up booking or tour statuses", async () => {
    const admin = await makeUser({ role: "admin" });
    const { booking } = await pendingBooking();
    await loginAs(admin);
    expect((await adminSetBookingStatus(booking.id, "hacked" as "confirmed"))?.error).toBe("Invalid status.");
    expect((await setTourRequestStatus("any-id", "expired" as "confirmed"))?.error).toBe("Invalid status.");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: booking.id } })).status).toBe("pending");
  });

  it("roles are only 'user' or 'admin'", async () => {
    const admin = await makeUser({ role: "admin" });
    const other = await makeUser();
    await loginAs(admin);
    expect((await adminSetRole(other.id, "superadmin" as "admin"))?.error).toBe("Invalid role.");
    expect((await prisma.user.findUniqueOrThrow({ where: { id: other.id } })).role).toBe("user");
  });
});

describe("login doesn't reveal which emails have accounts", () => {
  it("gives the same answer for an unknown email and a wrong password", async () => {
    const u = await makeUser({ email: "known@example.com" });
    const unknown = await login(undefined, form({ email: "nobody@example.com", password: "whatever1" }));
    const wrong = await login(undefined, form({ email: u.email, password: "whatever1" }));
    expect(unknown?.error).toBe("Incorrect email or password.");
    expect(wrong?.error).toBe(unknown?.error);
  });

  it("takes about as long for an unknown email (a password hash is always checked)", async () => {
    await makeUser({ email: "known@example.com" });
    const time = async (email: string) => {
      const t = performance.now();
      await login(undefined, form({ email, password: "whatever1" }));
      return performance.now() - t;
    };
    await time("warmup@example.com");
    const [unknown, known] = [await time("nobody@example.com"), await time("known@example.com")];
    // Without the dummy hash an unknown email returns in ~1 ms; with it both run a full bcrypt check.
    expect(unknown).toBeGreaterThan(known * 0.4);
  });
});
