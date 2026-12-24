import { expect, test } from "@playwright/test";
import { USERS } from "./env";
import { authFile, db, uid } from "./helpers";

// Hosts: any user can list hotels, add room types and see them on the dashboard.

test.describe("host dashboard", () => {
  test.use({ storageState: authFile("host3") });

  test("shows every hotel the host owns, with stats and booking tables", async ({ page }) => {
    const host = await db.user.findUniqueOrThrow({ where: { email: USERS.host3 }, include: { listings: true } });
    expect(host.listings.length).toBeGreaterThan(1); // one account, several hotels
    await page.goto("/host");
    await expect(page.getByRole("heading", { name: "Host dashboard" })).toBeVisible();
    for (const label of ["Requests to answer", "Upcoming stays", "Upcoming revenue"]) await expect(page.getByText(label)).toBeVisible();
    for (const h of host.listings) await expect(page.getByRole("link", { name: new RegExp(h.title) }).first()).toBeVisible();
  });

  test("creates a hotel, adds a room type, and it appears publicly", async ({ page }) => {
    const name = `E2E Test Hotel ${uid()}`;
    const country = await db.country.findFirstOrThrow({ orderBy: { name: "asc" } });

    await page.goto("/host");
    await page.getByRole("link", { name: "+ Add a hotel" }).click();
    await expect(page).toHaveURL("/host/hotels/new");
    await page.getByLabel("Hotel name", { exact: true }).fill(name);
    await page.getByLabel("Description", { exact: true }).first().fill("A quiet test hotel close to the beach, used by the automated tests.");
    await page.getByRole("combobox", { name: "Country", exact: true }).selectOption(country.id);
    await page.getByLabel("City", { exact: true }).fill("Testville");
    await page.getByRole("combobox", { name: "Type", exact: true }).selectOption("Boutique");
    await page.getByLabel("Address", { exact: true }).fill("1 Test Street");
    await page.getByLabel("Image URLs", { exact: true }).fill("https://images.unsplash.com/photo-1566073771259-6a8506099945");
    await page.getByRole("button", { name: "Create hotel and add rooms" }).click();
    await expect(page).toHaveURL(/\/host\/hotels\/[^/]+\?created=1/);

    const rooms = page.locator("form").filter({ has: page.getByRole("button", { name: "Add room" }) });
    await rooms.getByLabel("Room name", { exact: true }).fill("Sea View Double");
    await rooms.getByLabel("Beds", { exact: true }).fill("1 queen bed");
    await rooms.getByLabel("Price / night ($)", { exact: true }).fill("135");
    await rooms.getByLabel("Guests per room", { exact: true }).fill("2");
    await rooms.getByLabel("Number of rooms", { exact: true }).fill("4");
    await rooms.getByRole("button", { name: "Add room" }).click();
    await expect(page.getByText("Sea View Double").first()).toBeVisible();

    const hotel = await db.listing.findFirstOrThrow({ where: { title: name }, include: { rooms: true, host: true } });
    expect(hotel.host.email).toBe(USERS.host3);
    expect(hotel.rooms).toMatchObject([{ name: "Sea View Double", pricePerNight: 135, capacity: 2, quantity: 4 }]);

    await page.goto("/host");
    await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
    await page.goto(`/hotels/${hotel.id}`);
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

    // New hotels go straight into the sitemap for Google.
    expect(await (await page.request.get("/sitemap.xml")).text()).toContain(`/hotels/${hotel.id}</loc>`);
  });

  test("hotel form shows errors for missing fields", async ({ page }) => {
    await page.goto("/host/hotels/new");
    await page.getByRole("button", { name: "Create hotel and add rooms" }).click();
    await expect(page).toHaveURL("/host/hotels/new");
    await expect(page.locator("[id$='-error'], .text-red-600").first()).toBeVisible();
  });

  test("a host cannot manage another host's hotel", async ({ page }) => {
    const other = await db.listing.findFirstOrThrow({ where: { host: { email: USERS.host1 } } });
    const res = await page.goto(`/host/hotels/${other.id}`);
    expect(res?.status()).toBe(404);
  });
});
