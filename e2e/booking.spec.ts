import { expect, test, type Browser, type Page } from "@playwright/test";
import { bookingRef } from "../src/lib/format";
import { USERS } from "./env";
import { acceptNextDialog, authFile, day, db, uid } from "./helpers";

// The core journey: a guest requests a room, the hotel's host confirms or declines it,
// both sides message each other, and the guest can withdraw or cancel.

const HOTEL = "Garden Colombo Hotel"; // hosted by host1

async function as(browser: Browser, role: string): Promise<Page> {
  const ctx = await browser.newContext({ storageState: authFile(role) });
  return ctx.newPage();
}

/** The guest requests the first room type for the given nights; returns the new booking id. */
async function requestRoom(page: Page, from: number, to: number) {
  const hotel = await db.listing.findFirstOrThrow({ where: { title: HOTEL } });
  await page.goto(`/hotels/${hotel.id}?checkIn=${day(from)}&checkOut=${day(to)}`);
  await page.getByRole("button", { name: "Request to book" }).first().click();
  await expect(page).toHaveURL(/\/trips\/[^/?]+\?requested=1/);
  await expect(page.getByText("✓ Booking request sent!")).toBeVisible();
  return new URL(page.url()).pathname.split("/").pop()!;
}

test.describe("hotel booking requests", () => {
  test("guest requests → host confirms → guest sees it confirmed, with emails to both", async ({ browser }) => {
    const guest = await as(browser, "guest");
    const id = await requestRoom(guest, 40, 43);
    await expect(guest.getByText("Awaiting confirmation")).toBeVisible();
    const booking = await db.booking.findUniqueOrThrow({ where: { id } });
    expect(booking.status).toBe("pending");

    const host = await as(browser, "host1");
    await host.goto("/host");
    const row = host.getByRole("row", { name: new RegExp(bookingRef(id)) });
    await expect(row).toBeVisible();
    await row.getByRole("button", { name: "Confirm" }).click();
    await expect(host.getByRole("row", { name: new RegExp(bookingRef(id)) }).getByText("confirmed")).toBeVisible();

    await guest.goto(`/trips/${id}`);
    await expect(guest.getByText("confirmed", { exact: true }).first()).toBeVisible();
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("confirmed");
    await expect
      .poll(() => db.emailLog.count({ where: { to: USERS.guest, subject: { contains: "onfirmed" } } }))
      .toBeGreaterThan(0);
  });

  test("host declines a request", async ({ browser }) => {
    const guest = await as(browser, "guest");
    const id = await requestRoom(guest, 50, 52);
    const host = await as(browser, "host1");
    await host.goto(`/trips/${id}`);
    acceptNextDialog(host);
    await host.getByRole("button", { name: "Decline" }).click();
    await expect(host.getByText("rejected", { exact: true }).first()).toBeVisible();
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("rejected");
  });

  test("guest withdraws a pending request", async ({ browser }) => {
    const guest = await as(browser, "guest");
    const id = await requestRoom(guest, 55, 56);
    acceptNextDialog(guest);
    await guest.getByRole("button", { name: "Withdraw request" }).click();
    await expect(guest.getByText("cancelled", { exact: true }).first()).toBeVisible();
    expect((await db.booking.findUniqueOrThrow({ where: { id } })).status).toBe("cancelled");
  });

  test("guest and host message each other on a booking", async ({ browser }) => {
    const guest = await as(browser, "guest");
    const id = await requestRoom(guest, 65, 66);
    const question = `Is there parking? ${uid()}`;
    await guest.getByPlaceholder("Ask the hotel a question…").fill(question);
    await guest.getByRole("button", { name: "Send message" }).click();
    await expect(guest.getByText(question)).toBeVisible();

    const host = await as(browser, "host1");
    await host.goto(`/trips/${id}`);
    await expect(host.getByText(question)).toBeVisible();
    const answer = `Yes, free parking. ${uid()}`;
    await host.getByPlaceholder("Write to the guest…").fill(answer);
    await host.getByRole("button", { name: "Send message" }).click();

    await guest.reload();
    await expect(guest.getByText(answer)).toBeVisible();
  });

  test("a booking is private to its guest, host and admins", async ({ browser }) => {
    const guest = await as(browser, "guest");
    const id = await requestRoom(guest, 70, 71);
    const otherHost = await as(browser, "host3");
    const res = await otherHost.goto(`/trips/${id}`);
    expect(res?.status()).toBe(404);
    const admin = await as(browser, "admin");
    await admin.goto(`/trips/${id}`);
    await expect(admin.getByText(bookingRef(id)).first()).toBeVisible();
  });

  test("rooms that are fully blocked show as sold out", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: HOTEL }, include: { rooms: true } });
    const [from, to] = [day(120), day(122)];
    for (const r of hotel.rooms) {
      await db.roomBlock.create({ data: { roomId: r.id, startDate: new Date(from), endDate: new Date(to), rooms: r.quantity, note: "e2e" } });
    }
    await page.goto(`/hotels/${hotel.id}?checkIn=${from}&checkOut=${to}`);
    await expect(page.getByText("Sold out for your dates").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Request to book" })).toHaveCount(0);
    await db.roomBlock.deleteMany({ where: { note: "e2e" } });
  });

  test("signed-out visitors are sent to log in before requesting", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: HOTEL } });
    await page.goto(`/hotels/${hotel.id}?checkIn=${day(80)}&checkOut=${day(81)}`);
    await page.getByRole("button", { name: "Request to book" }).first().click();
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});

test.describe("my trips", () => {
  test.use({ storageState: authFile("guest") });

  test("lists the guest's stays and tour requests", async ({ page }) => {
    const user = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
    const booking = await db.booking.findFirstOrThrow({ where: { userId: user.id }, include: { listing: true } });
    await page.goto("/trips");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText(booking.listing.title).first()).toBeVisible();
  });
});
