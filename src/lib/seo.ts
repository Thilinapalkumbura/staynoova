import type { Metadata } from "next";

export const SITE_NAME = "Staynoova";
export const SITE_DESCRIPTION = "Find hotels country by country and book ready-made, day-by-day tours.";

type OpenGraph = NonNullable<Metadata["openGraph"]>;

/**
 * Open Graph tags for a page. Next.js replaces (doesn't merge) the layout's openGraph when a page sets one,
 * so the site-wide fields are repeated here.
 */
export function openGraph(page: OpenGraph): OpenGraph {
  return { siteName: SITE_NAME, type: "website", locale: "en_US", ...page };
}

/** For pages that must never appear in search results (accounts, dashboards, admin). */
export const NOINDEX: Metadata["robots"] = { index: false, follow: false };

/** schema.org data for the home page: the site (with its hotel search) and the company behind it. */
export function siteJsonLd(base: string) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${base}/#website`,
        name: SITE_NAME,
        url: `${base}/`,
        description: SITE_DESCRIPTION,
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${base}/hotels?q={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
      { "@type": "Organization", "@id": `${base}/#organization`, name: SITE_NAME, url: `${base}/` },
    ],
  };
}
