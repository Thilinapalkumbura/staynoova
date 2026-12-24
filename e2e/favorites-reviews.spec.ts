import { expect, test } from "@playwright/test";
import { USERS } from "./env";
import { authFile, day, db, uid } from "./helpers";

test.use({ storageState: authFile("guest") });

test("save a hotel, find it under Saved, then remove it", async ({ page }) => {
  const user = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
  const hotel = await db.listing.findFirstOrThrow({ where: { favorites: { none: { userId: user.id } }, hostId: { not: user.id } } });

  await page.goto(`/hotels/${hotel.id}`);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Remove from saved" })).toBeVisible();
  await expect.poll(() => db.favorite.count({ where: { userId: user.id, listingId: hotel.id } })).toBe(1);

  await page.goto("/saved");
  await expect(page.getByText(hotel.title).first()).toBeVisible();

  await page.goto(`/hotels/${hotel.id}`);
  await page.getByRole("button", { name: "Remove from saved" }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeVisible();
  await expect.poll(() => db.favorite.count({ where: { userId: user.id, listingId: hotel.id } })).toBe(0);
});

test("after a completed stay the guest can review the hotel once", async ({ page }) => {
  const user = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
  const hotel = await db.listing.findFirstOrThrow({
    where: { reviews: { none: { userId: user.id } }, bookings: { none: { userId: user.id } }, rooms: { some: {} } },
    include: { rooms: true },
  });
  // A finished, confirmed stay (made directly in the database).
  await db.booking.create({
    data: {
      listingId: hotel.id, roomId: hotel.rooms[0].id, userId: user.id, guests: 2, totalPrice: 200, status: "confirmed",
      checkIn: new Date(day(-10)), checkOut: new Date(day(-8)),
    },
  });

  const comment = `Lovely staff and a great breakfast. ${uid()}`;
  await page.goto(`/hotels/${hotel.id}`);
  await expect(page.getByText("How was your stay?")).toBeVisible();
  await page.getByRole("radio", { name: "4 stars" }).click();
  await page.getByPlaceholder("Share what you liked and anything that could be better").fill(comment);
  await page.getByRole("button", { name: "Post review" }).click();
  await expect(page.getByText("Thanks! Your review has been posted.")).toBeVisible();

  await expect(page.getByText(comment)).toBeVisible();
  await expect(page.getByText("How was your stay?")).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Thanks! Your review has been posted.")).toBeVisible(); // still there after a reload
  expect(await db.review.findFirstOrThrow({ where: { userId: user.id, listingId: hotel.id } })).toMatchObject({ rating: 4 });
});

test("no review form without a completed stay", async ({ page }) => {
  const user = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
  const hotel = await db.listing.findFirstOrThrow({ where: { bookings: { none: { userId: user.id } } } });
  await page.goto(`/hotels/${hotel.id}`);
  await expect(page.getByText("How was your stay?")).toHaveCount(0);
});
