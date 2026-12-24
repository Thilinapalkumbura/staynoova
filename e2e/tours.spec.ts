import { expect, test } from "@playwright/test";
import { authFile, day, db, uid } from "./helpers";

// Tours: a guest sends a request for a start date and group size; an admin confirms it.

test("guest requests a tour and an admin confirms it", async ({ browser }) => {
  const tour = await db.itinerary.findFirstOrThrow({ where: { published: true, departures: "[]" } });
  const note = `Vegetarian meals please ${uid()}`;

  const guest = await (await browser.newContext({ storageState: authFile("guest") })).newPage();
  await guest.goto(`/tours/${tour.slug}`);
  await guest.getByLabel("Start date").fill(day(45));
  await guest.getByLabel(/travel/i).selectOption("2");
  await guest.getByPlaceholder("Room preferences, dietary needs, questions…").fill(note);
  await guest.getByRole("button", { name: "Request this tour" }).click();
  await expect(guest).toHaveURL(/\/trips\?tour=requested/);
  await expect(guest.locator("#tours").getByText(tour.title).first()).toBeVisible();

  const request = await db.tourBooking.findFirstOrThrow({ where: { note } });
  expect(request).toMatchObject({ status: "pending", travelers: 2, totalPrice: tour.pricePerPerson * 2 });

  const admin = await (await browser.newContext({ storageState: authFile("admin") })).newPage();
  await admin.goto("/admin/tour-requests?status=pending");
  const row = admin.getByRole("row", { name: new RegExp(note) });
  await row.getByRole("button", { name: "Confirm" }).click();
  await expect.poll(async () => (await db.tourBooking.findUniqueOrThrow({ where: { id: request.id } })).status).toBe("confirmed");
});

test("tour request needs a start date in the future", async ({ browser }) => {
  const tour = await db.itinerary.findFirstOrThrow({ where: { published: true, departures: "[]" } });
  const guest = await (await browser.newContext({ storageState: authFile("guest") })).newPage();
  await guest.goto(`/tours/${tour.slug}`);
  const date = guest.getByLabel("Start date");
  await expect(date).toHaveAttribute("min", /\d{4}-\d{2}-\d{2}/);
  await expect(date).toHaveAttribute("required", "");
});
