import { expect, test, type Page } from "@playwright/test";
import { USERS } from "./env";
import { authFile, db, uid } from "./helpers";

// Security as seen from the browser: headers, cookies, injected content, private files.

/** Collects Content-Security-Policy violations and script errors while a page loads. */
function watchForProblems(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" && /Content Security Policy|Refused to/i.test(m.text())) problems.push(m.text());
  });
  page.on("pageerror", (e) => problems.push(`script error: ${e.message}`));
  return problems;
}

test.describe("security headers", () => {
  test("a Content-Security-Policy is sent with the key protections", async ({ request }) => {
    const csp = (await request.get("/")).headers()["content-security-policy"];
    expect(csp).toBeTruthy();
    for (const rule of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'"]) {
      expect(csp).toContain(rule);
    }
    expect(csp).not.toContain("unsafe-eval"); // only allowed in development
  });

  test("the policy doesn't break any page (maps, forms, admin email preview)", async ({ browser }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" } });
    const tour = await db.itinerary.findFirstOrThrow({ where: { published: true } });
    const country = await db.country.findFirstOrThrow({ where: { hotels: { some: {} } } });
    const visits: [string | null, string[]][] = [
      [null, ["/", "/hotels", "/hotels?view=map", `/hotels/${hotel.id}`, `/tours/${tour.slug}`, `/destinations/${country.slug}`, "/login", "/signup"]],
      ["host1", ["/host", `/host/hotels/${hotel.id}`, "/host/hotels/new"]],
      ["admin", ["/admin", "/admin/emails", "/admin/reports"]],
    ];
    for (const [role, paths] of visits) {
      const ctx = await browser.newContext(role ? { storageState: authFile(role) } : {});
      const page = await ctx.newPage();
      const problems = watchForProblems(page);
      for (const path of paths) {
        await page.goto(path);
        await page.waitForLoadState("networkidle");
      }
      expect(problems, `${role ?? "visitor"}: ${paths.join(", ")}`).toEqual([]);
      await ctx.close();
    }
  });

  test("other sites can't put the page in a frame", async ({ request }) => {
    const h = (await request.get("/login")).headers();
    expect(h["x-frame-options"]).toBe("DENY");
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
  });
});

test.describe("session cookie", () => {
  test("is HttpOnly and SameSite=Lax, so scripts and other sites can't use it", async ({ browser }) => {
    const ctx = await browser.newContext({ storageState: authFile("guest") });
    const session = (await ctx.cookies()).find((c) => c.name === "session");
    expect(session).toMatchObject({ httpOnly: true, sameSite: "Lax", path: "/" });
    const page = await ctx.newPage();
    await page.goto("/");
    expect(await page.evaluate(() => document.cookie)).not.toContain("session=");
    await ctx.close();
  });

  test("a forged session cookie is ignored", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addCookies([{ name: "session", value: "eyJhbGciOiJub25lIn0.eyJzdWIiOiJ4In0.", url: "http://localhost:3100" }]);
    const page = await ctx.newPage();
    await page.goto("/admin");
    await expect(page).toHaveURL(/\/login/);
    await ctx.close();
  });
});

test.describe("content people type is shown, never run", () => {
  test("HTML and scripts in reviews and messages are displayed as text", async ({ browser }) => {
    const guest = await db.user.findUniqueOrThrow({ where: { email: USERS.guest } });
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" }, include: { rooms: true } });
    const attack = `<img src=x onerror="window.__xss=1"><script>window.__xss=1</script> ${uid()}`;
    await db.review.create({ data: { listingId: hotel.id, userId: guest.id, rating: 5, comment: attack } });
    const booking = await db.booking.create({
      data: { listingId: hotel.id, roomId: hotel.rooms[0].id, userId: guest.id, guests: 1, totalPrice: 100, status: "pending", checkIn: new Date(Date.now() + 200 * 864e5), checkOut: new Date(Date.now() + 201 * 864e5) },
    });
    await db.message.create({ data: { bookingId: booking.id, senderId: guest.id, body: attack } });

    const page = await (await browser.newContext({ storageState: authFile("host1") })).newPage();
    for (const path of [`/hotels/${hotel.id}`, `/trips/${booking.id}`]) {
      await page.goto(path);
      await expect(page.getByText(attack).first(), path).toBeVisible();
      expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss), path).toBeUndefined();
    }
  });

  test("the admin email preview is sandboxed", async ({ browser }) => {
    const page = await (await browser.newContext({ storageState: authFile("admin") })).newPage();
    await page.goto("/admin/emails");
    const frame = page.locator("iframe").first();
    await expect(frame).toHaveAttribute("sandbox", "");
  });
});

test.describe("files and internals stay private", () => {
  test("uploads can't be used to read other files", async ({ request }) => {
    for (const path of ["/uploads/..%2F.env", "/uploads/..%2F..%2Fpackage.json", "/uploads/%2e%2e%2f.env", "/uploads/test.html", "/uploads/.env"]) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(404);
      expect(await res.text(), path).not.toMatch(/SESSION_SECRET|DATABASE_URL|"dependencies"/);
    }
  });

  test("project files aren't served", async ({ request }) => {
    for (const path of ["/.env", "/.env.example", "/package.json", "/prisma/schema.prisma", "/.git/config", "/next.config.ts"]) {
      expect((await request.get(path)).status(), path).toBe(404);
    }
  });

  test("the health check reveals nothing beyond up/down", async ({ request }) => {
    expect(await (await request.get("/api/health")).json()).toEqual({ ok: true });
  });

  test("address search needs an account", async ({ request }) => {
    expect((await request.get("/api/geocode?q=Colombo")).status()).toBe(401);
  });

  test("errors don't show stack traces or server details", async ({ request }) => {
    const res = await request.get("/hotels/%E0%A4%A");
    expect([400, 404]).toContain(res.status());
    expect(await res.text()).not.toMatch(/at \w+ \(|node_modules|prisma\.|\/Users\//);
    expect(res.headers()["x-powered-by"]).toBeUndefined();
  });
});
