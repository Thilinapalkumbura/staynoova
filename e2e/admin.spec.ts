import { expect, test } from "@playwright/test";
import { authFile, db, uid } from "./helpers";

// The admin panel: every section loads, and admins can manage countries and users.

test.describe("admin panel", () => {
  test.use({ storageState: authFile("admin") });

  const SECTIONS: [string, string][] = [
    ["/admin", "Overview"],
    ["/admin/countries", "Countries"],
    ["/admin/hotels", "Hotels"],
    ["/admin/tours", "Tours"],
    ["/admin/bookings", "Hotel bookings"],
    ["/admin/tour-requests", "Tour requests"],
    ["/admin/reports", "Reports"],
    ["/admin/users", "Users"],
    ["/admin/reviews", "Reviews"],
    ["/admin/emails", "Emails"],
  ];

  for (const [url, heading] of SECTIONS) {
    test(`${url} loads`, async ({ page }) => {
      const res = await page.goto(url);
      expect(res?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1, name: new RegExp(heading) })).toBeVisible();
    });
  }

  test("adds a country, which then appears on the destinations page", async ({ page }) => {
    const name = `Testland ${uid()}`;
    await page.goto("/admin/countries");
    const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Add country" }) });
    await form.getByLabel("Country name").fill(name);
    await form.getByLabel("Description").fill("A country made by the automated tests.");
    await form.getByLabel("…or image URL").fill("https://images.unsplash.com/photo-1507525428034-b723cf961d3e");
    await form.getByRole("button", { name: "Add country" }).click();
    await expect.poll(() => db.country.count({ where: { name } })).toBe(1);
    await page.goto("/destinations");
    await expect(page.getByText(name).first()).toBeVisible();
  });

  test("bookings CSV export downloads", async ({ page }) => {
    const res = await page.request.get("/admin/reports/bookings.csv");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-type"]).toContain("text/csv");
    expect((await res.text()).split("\n")[0].length).toBeGreaterThan(10);
  });
});

test.describe("who can open what", () => {
  test("signed-out visitors are sent to log in", async ({ page }) => {
    for (const url of ["/admin", "/host", "/trips", "/saved", "/host/hotels/new"]) {
      await page.goto(url);
      await expect(page, url).toHaveURL(/\/login\?next=/);
    }
  });

  test("non-admins get a 404 for the admin panel", async ({ browser }) => {
    for (const role of ["guest", "host1"]) {
      const page = await (await browser.newContext({ storageState: authFile(role) })).newPage();
      for (const url of ["/admin", "/admin/users", "/admin/reports/bookings.csv"]) {
        const res = await page.goto(url).catch(() => null);
        expect(res?.status(), `${role} ${url}`).toBe(404);
      }
    }
  });

  test("only admins see the Admin link", async ({ browser }) => {
    const guest = await (await browser.newContext({ storageState: authFile("guest") })).newPage();
    await guest.goto("/");
    await expect(guest.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
    const admin = await (await browser.newContext({ storageState: authFile("admin") })).newPage();
    await admin.goto("/");
    await expect(admin.getByRole("link", { name: "Admin", exact: true })).toBeVisible();
  });
});
