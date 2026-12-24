import { expect, test } from "@playwright/test";
import { day, db } from "./helpers";

// What anyone can do without an account: browse, search and look at hotels and tours.

test.describe("public pages", () => {
  test("home page shows countries, tours and top hotels", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hotels and tours, country by country.");
    await expect(page.getByRole("heading", { name: "Explore by country" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Ready-made itineraries" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Top-rated hotels" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Log in" }).first()).toBeVisible();
  });

  test("main navigation reaches hotels, destinations and tours", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("banner");
    await nav.getByRole("link", { name: "Hotels", exact: true }).click();
    await expect(page).toHaveURL(/\/hotels$/);
    await nav.getByRole("link", { name: "Destinations", exact: true }).click();
    await expect(page).toHaveURL(/\/destinations$/);
    await nav.getByRole("link", { name: "Tours", exact: true }).click();
    await expect(page).toHaveURL(/\/tours$/);
  });

  test("searching by country and text narrows the hotel list", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" }, include: { country: true } });
    await page.goto("/");
    await page.getByPlaceholder("City, hotel or place").first().fill("Colombo");
    await page.getByRole("button", { name: /search/i }).first().click();
    await expect(page).toHaveURL(/\/hotels\?.*q=Colombo/);
    await expect(page.getByRole("link", { name: /Garden Colombo Hotel/ }).first()).toBeVisible();

    await page.goto(`/hotels?country=${hotel.country.slug}`);
    const others = await db.listing.findMany({ where: { NOT: { countryId: hotel.countryId } }, select: { title: true }, take: 1 });
    await expect(page.getByRole("link", { name: /Garden Colombo Hotel/ }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: others[0].title })).toHaveCount(0);
  });

  test("a search with no match says so", async ({ page }) => {
    await page.goto("/hotels?q=zzqxnothingmatches");
    await expect(page.getByText(/no hotels/i).first()).toBeVisible();
  });

  test("hotel page shows details, rooms and prices for chosen dates", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" }, include: { rooms: true } });
    await page.goto(`/hotels/${hotel.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Garden Colombo Hotel" })).toBeVisible();
    await expect(page.getByText("Choose dates above to see availability.").first()).toBeVisible();

    await page.goto(`/hotels/${hotel.id}?checkIn=${day(60)}&checkOut=${day(62)}`);
    await expect(page.getByText(/Showing prices for/)).toBeVisible();
    for (const room of hotel.rooms) await expect(page.getByText(room.name, { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Request to book" }).first()).toBeVisible();
  });

  test("the sidebar button takes you to the date picker, or to the rooms once dates are chosen", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" } });
    await page.goto(`/hotels/${hotel.id}`);
    await page.getByRole("link", { name: "Choose dates" }).click();
    await expect(page.getByLabel("Check in")).toBeFocused();
    await expect(page).toHaveURL(/#rooms$/);

    await page.goto(`/hotels/${hotel.id}?checkIn=${day(60)}&checkOut=${day(62)}`);
    await expect(page.getByRole("link", { name: "Choose dates" })).toHaveCount(0);
    await page.getByRole("link", { name: "See rooms" }).click();
    await expect(page.getByRole("heading", { name: "Rooms & availability" })).toBeInViewport();
  });

  test("destinations list countries and each country page has its hotels", async ({ page }) => {
    const country = await db.country.findFirstOrThrow({ where: { hotels: { some: {} } }, include: { hotels: { take: 1 } } });
    await page.goto("/destinations");
    await page.getByRole("link", { name: new RegExp(country.name) }).first().click();
    await expect(page).toHaveURL(`/destinations/${country.slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(country.name);
    await expect(page.getByText(country.hotels[0].title).first()).toBeVisible();
  });

  test("tours list and a tour page with its day-by-day plan", async ({ page }) => {
    const tour = await db.itinerary.findFirstOrThrow({ where: { published: true }, include: { days: { orderBy: { day: "asc" } } } });
    await page.goto("/tours");
    await page.getByRole("link", { name: new RegExp(tour.title) }).first().click();
    await expect(page).toHaveURL(`/tours/${tour.slug}`);
    await expect(page.getByRole("heading", { level: 1, name: tour.title })).toBeVisible();
    await expect(page.getByText(tour.days[0].title).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Request this tour" })).toBeVisible();
  });

  test("unpublished tours are not shown", async ({ page }) => {
    const draft = await db.itinerary.create({
      data: {
        title: "Secret draft tour", slug: `draft-${Date.now()}`, summary: "Draft", description: "Draft",
        pricePerPerson: 100, published: false, images: "[]",
        country: { connect: { id: (await db.country.findFirstOrThrow()).id } },
      },
    });
    await page.goto("/tours");
    await expect(page.getByText("Secret draft tour")).toHaveCount(0);
    const res = await page.goto(`/tours/${draft.slug}`);
    expect(res?.status()).toBe(404);
  });

  test("changing the currency converts prices and is remembered", async ({ page }) => {
    await page.goto("/hotels");
    await expect(page.getByText(/\$\d/).first()).toBeVisible();
    await page.getByLabel("Currency").first().selectOption("EUR");
    await expect(page.getByText(/€\s?\d/).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(/€\s?\d/).first()).toBeVisible();
  });

  test("unknown pages and hotels show the 404 page", async ({ page }) => {
    for (const url of ["/no-such-page", "/hotels/does-not-exist", "/destinations/atlantis", "/tours/nope"]) {
      const res = await page.goto(url);
      expect(res?.status(), url).toBe(404);
      await expect(page.getByText("We can't find that page")).toBeVisible();
    }
  });

  test("health check reports the database is up", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
  });
});
