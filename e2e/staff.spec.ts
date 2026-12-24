import { expect, test, type Page } from "@playwright/test";
import { USERS } from "./env";
import { authFile, db, day, uid } from "./helpers";

// Company staff (role "staff") and hotel staff (reception at one hotel): what they see and can do,
// and that everything else stays out of reach.

/** A new pending request at a hotel, from the demo guest. */
async function pendingRequest(hotelId: string, offsetDays: number) {
  const guest = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
  const room = await db.room.findFirstOrThrow({ where: { listingId: hotelId } });
  return db.booking.create({
    data: {
      listingId: hotelId, roomId: room.id, userId: guest.id, rooms: 1, guests: 1, totalPrice: room.pricePerNight * 2,
      checkIn: new Date(day(offsetDays)), checkOut: new Date(day(offsetDays + 2)), status: "pending", expiresAt: new Date(Date.now() + 864e5),
    },
  });
}

const receptionHotel = async () => {
  const member = await db.hotelStaff.findFirstOrThrow({ where: { user: { email: USERS.reception } }, include: { listing: true } });
  return member.listing;
};

async function confirmOnBookingPage(page: Page, bookingId: string) {
  await page.goto(`/trips/${bookingId}`);
  await page.getByRole("button", { name: "Confirm request" }).click();
  await expect.poll(async () => (await db.booking.findUnique({ where: { id: bookingId } }))?.status).toBe("confirmed");
}

test.describe("company staff", () => {
  test.use({ storageState: authFile("staff") });

  test("get a staff panel with only bookings, tour requests and reviews", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "Staff", exact: true }).click();
    await expect(page.locator("aside").getByText("Staff panel")).toBeVisible();
    const nav = page.getByRole("navigation").filter({ hasText: "Hotel bookings" });
    for (const label of ["Overview", "Hotel bookings", "Tour requests", "Reviews"]) await expect(nav.getByRole("link", { name: label })).toBeVisible();
    for (const label of ["Countries", "Hotels & rooms", "Tours", "Reports", "Users", "Emails"]) await expect(nav.getByRole("link", { name: label })).toHaveCount(0);
    // No revenue figures for staff.
    await expect(page.getByText("Hotel booking value")).toHaveCount(0);

    for (const url of ["/admin/bookings", "/admin/tour-requests", "/admin/reviews"]) {
      expect((await page.goto(url))?.status()).toBe(200);
    }
    await page.goto("/admin/bookings");
    await expect(page.getByRole("button", { name: "Delete" })).toHaveCount(0);
  });

  test("can't open admin-only pages", async ({ page }) => {
    for (const url of ["/admin/users", "/admin/countries", "/admin/hotels", "/admin/tours", "/admin/reports", "/admin/emails"]) {
      expect((await page.goto(url))?.status(), url).toBe(404);
    }
    expect((await page.request.get("/admin/reports/bookings.csv")).status()).toBe(404);
  });

  test("confirm any hotel's booking request", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { host: { email: USERS.host3 } } });
    const booking = await pendingRequest(hotel.id, 90);
    await confirmOnBookingPage(page, booking.id);
    await expect(page.getByRole("link", { name: /Staff bookings/ })).toBeVisible();
  });
});

test.describe("hotel staff (reception)", () => {
  test.use({ storageState: authFile("reception") });

  test("see their hotel on the dashboard, without payouts or hotel settings", async ({ page }) => {
    const hotel = await receptionHotel();
    await page.goto("/host");
    const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Hotels you work at" }) });
    await expect(section.getByRole("link", { name: hotel.title })).toBeVisible();
    await expect(page.getByText(/Your payout/)).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Manage hotel & rooms" })).toHaveCount(0);
    expect((await page.goto(`/host/hotels/${hotel.id}`))?.status()).toBe(404);
    expect((await page.goto("/admin"))?.status()).toBe(404);
  });

  test("confirm requests for their hotel, but can't see other hotels' bookings", async ({ page }) => {
    const hotel = await receptionHotel();
    const mine = await pendingRequest(hotel.id, 95);
    await confirmOnBookingPage(page, mine.id);
    await expect(page.getByRole("link", { name: /Host dashboard/ })).toBeVisible();

    const other = await db.listing.findFirstOrThrow({ where: { host: { email: USERS.host3 } } });
    const theirs = await pendingRequest(other.id, 100);
    expect((await page.goto(`/trips/${theirs.id}`))?.status()).toBe(404);
  });
});

test.describe("hotel owner", () => {
  test.use({ storageState: authFile("host1") });

  test("adds and removes hotel staff by email", async ({ page }) => {
    const hotel = await receptionHotel(); // one of host1's hotels
    const email = `frontdesk-${uid()}@staynoova.test`;
    await db.user.create({ data: { name: "Front Desk", email, emailVerified: new Date() } });

    await page.goto(`/host/hotels/${hotel.id}`);
    const section = page.locator("#staff");
    await expect(section.getByText("Rani Reception")).toBeVisible();
    await section.getByLabel("Email of their Staynoova account").fill("nobody-here@staynoova.test");
    await section.getByRole("button", { name: "Add staff" }).click();
    await expect(section.getByText(/No account uses this email/)).toBeVisible();

    await section.getByLabel("Email of their Staynoova account").fill(email);
    await section.getByRole("button", { name: "Add staff" }).click();
    await expect(section.getByText("Front Desk can now handle this hotel's bookings.")).toBeVisible();
    await expect.poll(() => db.hotelStaff.count({ where: { listingId: hotel.id, user: { email } } })).toBe(1);

    page.once("dialog", (d) => d.accept());
    await section.getByRole("listitem").filter({ hasText: "Front Desk" }).getByRole("button", { name: "Remove" }).click();
    await expect.poll(() => db.hotelStaff.count({ where: { listingId: hotel.id, user: { email } } })).toBe(0);
  });
});
