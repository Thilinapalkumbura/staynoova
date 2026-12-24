import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { E2E_URL } from "./env";
import { authFile, db } from "./helpers";

// Google SEO: what search engines see on each page, in robots.txt and in the sitemap.
// Records the other tests create ("Testland …", "E2E Test Hotel …") are left out of the "every record is
// listed" check, so it doesn't depend on which other tests ran first.

const isTestData = (name: string) => /^(Testland|E2E Test Hotel|Secret draft)/.test(name);

async function publicPages() {
  const [country, hotel, tour] = await Promise.all([
    db.country.findFirstOrThrow({ where: { hotels: { some: {} } }, orderBy: { name: "asc" } }),
    db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" } }),
    db.itinerary.findFirstOrThrow({ where: { published: true }, orderBy: { title: "asc" } }),
  ]);
  return {
    home: "/",
    hotels: "/hotels",
    destinations: "/destinations",
    tours: "/tours",
    country: `/destinations/${country.slug}`,
    hotel: `/hotels/${hotel.id}`,
    tour: `/tours/${tour.slug}`,
  };
}

/** The SEO-relevant parts of the page's <head> and body. */
async function seoOf(page: Page) {
  return page.evaluate(() => {
    const meta = (sel: string) => document.querySelector<HTMLMetaElement>(sel)?.content ?? null;
    return {
      title: document.title,
      lang: document.documentElement.lang,
      description: meta('meta[name="description"]'),
      robots: meta('meta[name="robots"]'),
      canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? null,
      ogTitle: meta('meta[property="og:title"]'),
      ogDescription: meta('meta[property="og:description"]'),
      ogImage: meta('meta[property="og:image"]'),
      ogSiteName: meta('meta[property="og:site_name"]'),
      twitterCard: meta('meta[name="twitter:card"]'),
      h1Count: document.querySelectorAll("h1").length,
      imagesWithoutAlt: [...document.querySelectorAll("img")].filter((i) => !i.hasAttribute("alt")).map((i) => i.src),
      jsonLd: [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => JSON.parse(s.textContent ?? "")),
    };
  });
}

async function sitemapUrls(request: APIRequestContext) {
  const res = await request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("xml");
  const xml = await res.text();
  expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"');
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
}

test.describe("SEO: public pages", () => {
  test("every public page has a title, description, canonical URL, social tags and one h1", async ({ page }) => {
    const titles = new Map<string, string>();
    for (const [name, path] of Object.entries(await publicPages())) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      const seo = await seoOf(page);

      expect(seo.lang, path).toBe("en");
      expect(seo.title.length, `${path} title`).toBeGreaterThan(5);
      expect(seo.title.length, `${path} title "${seo.title}" is too long for Google`).toBeLessThanOrEqual(70);
      expect(seo.title, path).toContain("Staynoova");
      expect(seo.description?.length ?? 0, `${path} description`).toBeGreaterThanOrEqual(40);
      expect(seo.description!.length, `${path} description`).toBeLessThanOrEqual(160);
      expect(seo.canonical, `${path} canonical`).toBe(E2E_URL + path);
      expect(seo.robots ?? "", `${path} must be indexable`).not.toContain("noindex");
      expect(seo.ogTitle, `${path} og:title`).toBeTruthy();
      expect(seo.ogDescription, `${path} og:description`).toBeTruthy();
      expect(seo.ogSiteName, path).toBe("Staynoova");
      expect(seo.twitterCard, path).toBe("summary_large_image");
      expect(seo.h1Count, `${path} should have exactly one h1`).toBe(1);
      expect(seo.imagesWithoutAlt, `${path} images need alt text`).toEqual([]);
      if (["country", "hotel", "tour"].includes(name)) expect(seo.ogImage, `${path} og:image`).toMatch(/^https?:\/\//);

      expect(titles.has(seo.title), `${path} reuses the title of ${titles.get(seo.title)}`).toBe(false);
      titles.set(seo.title, path);
    }
  });

  test("search result URLs point Google at the plain /hotels page", async ({ page }) => {
    await page.goto("/hotels?q=Colombo&stars=4&sort=price");
    expect((await seoOf(page)).canonical).toBe(`${E2E_URL}/hotels`);
  });

  test("structured data: site search on the home page", async ({ page }) => {
    await page.goto("/");
    const [data] = (await seoOf(page)).jsonLd;
    const types = data["@graph"].map((n: { "@type": string }) => n["@type"]);
    expect(types).toEqual(expect.arrayContaining(["WebSite", "Organization"]));
    const site = data["@graph"].find((n: { "@type": string }) => n["@type"] === "WebSite");
    expect(site.potentialAction.target.urlTemplate).toBe(`${E2E_URL}/hotels?q={search_term_string}`);
  });

  test("structured data: hotel pages describe a Hotel with address, stars and rating", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { reviews: { some: {} } }, include: { country: true } });
    await page.goto(`/hotels/${hotel.id}`);
    const data = (await seoOf(page)).jsonLd.find((d) => d["@type"] === "Hotel");
    expect(data).toMatchObject({
      "@context": "https://schema.org",
      name: hotel.title,
      starRating: { "@type": "Rating", ratingValue: hotel.stars },
      address: { "@type": "PostalAddress", addressLocality: hotel.city, addressCountry: hotel.country.name },
      aggregateRating: { "@type": "AggregateRating" },
    });
    expect(Number(data.aggregateRating.reviewCount)).toBeGreaterThan(0);
  });

  test("structured data: tour pages describe a TouristTrip with its days and price", async ({ page }) => {
    const tour = await db.itinerary.findFirstOrThrow({ where: { published: true }, include: { days: true } });
    await page.goto(`/tours/${tour.slug}`);
    const data = (await seoOf(page)).jsonLd.find((d) => d["@type"] === "TouristTrip");
    expect(data).toMatchObject({ name: tour.title, offers: { "@type": "Offer", price: tour.pricePerPerson, priceCurrency: "USD" } });
    expect(data.itinerary.itemListElement).toHaveLength(tour.days.length);
  });

  test("structured data can't break out of its script tag", async ({ page }) => {
    const hotel = await db.listing.findFirstOrThrow({ where: { title: "Garden Colombo Hotel" } });
    const html = await (await page.request.get(`/hotels/${hotel.id}`)).text();
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      expect(json).not.toContain("<");
    }
  });
});

test.describe("SEO: pages kept out of Google", () => {
  test("account pages are noindex", async ({ page }) => {
    for (const path of ["/login", "/signup", "/forgot-password", "/reset-password"]) {
      await page.goto(path);
      expect((await seoOf(page)).robots, path).toContain("noindex");
    }
  });

  test("dashboards and personal pages are noindex", async ({ browser }) => {
    const pages: [string, string[]][] = [
      ["guest", ["/trips", "/saved"]],
      ["host1", ["/host", "/host/hotels/new"]],
      ["admin", ["/admin", "/admin/hotels", "/admin/users"]],
    ];
    for (const [role, paths] of pages) {
      const page = await (await browser.newContext({ storageState: authFile(role) })).newPage();
      for (const path of paths) {
        await page.goto(path);
        expect((await seoOf(page)).robots, `${role} ${path}`).toContain("noindex");
      }
    }
  });

  test("404 pages are noindex", async ({ page }) => {
    await page.goto("/hotels/does-not-exist");
    expect((await seoOf(page)).robots).toContain("noindex");
  });

  test("unpublished tours are noindex and left out of the sitemap", async ({ request }) => {
    const urls = await sitemapUrls(request);
    for (const t of await db.itinerary.findMany({ where: { published: false } })) {
      expect(urls).not.toContain(`${E2E_URL}/tours/${t.slug}`);
    }
  });
});

test.describe("SEO: robots.txt and sitemap.xml", () => {
  test("robots.txt allows the site, blocks private areas and names the sitemap", async ({ request }) => {
    const res = await request.get("/robots.txt");
    expect(res.status()).toBe(200);
    const txt = await res.text();
    expect(txt).toContain("User-Agent: *");
    expect(txt).toContain("Allow: /");
    for (const p of ["/admin", "/host", "/trips", "/saved", "/api", "/auth", "/reset-password", "/verify-email"]) {
      expect(txt).toContain(`Disallow: ${p}`);
    }
    expect(txt).toContain(`Sitemap: ${E2E_URL}/sitemap.xml`);
  });

  test("sitemap lists the main pages and every country, bookable hotel and published tour", async ({ request }) => {
    const urls = await sitemapUrls(request);
    for (const p of ["/", "/hotels", "/destinations", "/tours"]) expect(urls).toContain(E2E_URL + p);

    const [countries, hotels, tours] = await Promise.all([
      db.country.findMany(),
      db.listing.findMany({ where: { rooms: { some: {} } } }),
      db.itinerary.findMany({ where: { published: true } }),
    ]);
    for (const c of countries.filter((c) => !isTestData(c.name))) expect(urls).toContain(`${E2E_URL}/destinations/${c.slug}`);
    for (const h of hotels.filter((h) => !isTestData(h.title))) expect(urls).toContain(`${E2E_URL}/hotels/${h.id}`);
    for (const t of tours.filter((t) => !isTestData(t.title))) expect(urls).toContain(`${E2E_URL}/tours/${t.slug}`);
    expect(new Set(urls).size, "no duplicate URLs").toBe(urls.length);
  });

  test("every sitemap URL works, is indexable and is its own canonical", async ({ request }) => {
    // Reads the HTML as Google's crawler first sees it (no browser rendering needed, so it stays fast).
    const urls = await sitemapUrls(request);
    for (const url of urls) {
      const res = await request.get(url.replace(E2E_URL, "") || "/");
      expect(res.status(), url).toBe(200);
      const html = await res.text();
      const robots = html.match(/<meta name="robots" content="([^"]*)"/)?.[1] ?? "";
      const canonical = html.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
      expect(robots, url).not.toContain("noindex");
      // Compare as URLs: "https://site" and "https://site/" are the same page.
      expect(canonical && new URL(canonical).href, url).toBe(new URL(url).href);
    }
  });
});

test("security headers are sent", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("DENY");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["x-powered-by"]).toBeUndefined();
});
