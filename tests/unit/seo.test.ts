import { describe, expect, it } from "vitest";
import { NOINDEX, openGraph, SITE_DESCRIPTION, SITE_NAME, siteJsonLd } from "@/lib/seo";

describe("openGraph", () => {
  it("always carries the site-wide fields, because Next.js replaces the layout's openGraph", () => {
    expect(openGraph({ title: "Garden Colombo Hotel", images: ["https://x/1.jpg"] })).toEqual({
      siteName: SITE_NAME,
      type: "website",
      locale: "en_US",
      title: "Garden Colombo Hotel",
      images: ["https://x/1.jpg"],
    });
  });
  it("lets a page override the defaults", () => {
    expect(openGraph({ type: "article" })).toMatchObject({ type: "article", siteName: SITE_NAME });
  });
});

describe("NOINDEX", () => {
  it("keeps pages out of search results and stops link following", () => {
    expect(NOINDEX).toEqual({ index: false, follow: false });
  });
});

describe("siteJsonLd", () => {
  const data = siteJsonLd("https://staynoova.com");
  const node = (type: string) => data["@graph"].find((n) => n["@type"] === type)!;

  it("describes the website and the organization", () => {
    expect(data["@context"]).toBe("https://schema.org");
    expect(node("WebSite")).toMatchObject({ name: SITE_NAME, url: "https://staynoova.com/", description: SITE_DESCRIPTION });
    expect(node("Organization")).toMatchObject({ name: SITE_NAME, url: "https://staynoova.com/" });
  });

  it("offers Google a site search box that opens the hotel search", () => {
    expect(node("WebSite")).toMatchObject({
      potentialAction: {
        "@type": "SearchAction",
        target: { urlTemplate: "https://staynoova.com/hotels?q={search_term_string}" },
        "query-input": "required name=search_term_string",
      },
    });
  });
});
