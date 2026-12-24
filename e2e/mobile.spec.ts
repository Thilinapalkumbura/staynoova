import { expect, test } from "@playwright/test";
import { db } from "./helpers";

// Runs on a phone-sized screen (the "mobile" project): key pages fit and are usable.

test("pages fit the phone screen without sideways scrolling", async ({ page }) => {
  const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" } });
  for (const path of ["/", "/hotels", "/destinations", "/tours", `/hotels/${hotel.id}`, "/login"]) {
    await page.goto(path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(1);
  }
});

test("search works from the home page on a phone", async ({ page }) => {
  await page.goto("/");
  await page.getByPlaceholder("City, hotel or place").first().fill("Colombo");
  await page.getByRole("button", { name: "Search" }).first().click();
  await expect(page).toHaveURL(/\/hotels\?.*q=Colombo/);
  await expect(page.getByRole("link", { name: /Garden Colombo Hotel/ }).first()).toBeVisible();
});
