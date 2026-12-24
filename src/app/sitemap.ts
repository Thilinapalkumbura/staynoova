import type { MetadataRoute } from "next";
import { prisma } from "@/lib/db";
import { appUrl } from "@/lib/email";

// Built on each request: new hotels and tours appear at once, and the app can be
// built (e.g. in Docker) without a database. Crawlers fetch it rarely, so this is cheap.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = appUrl();
  const [countries, hotels, tours] = await Promise.all([
    prisma.country.findMany({ select: { slug: true } }),
    prisma.listing.findMany({ where: { rooms: { some: {} } }, select: { id: true, createdAt: true } }),
    prisma.itinerary.findMany({ where: { published: true }, select: { slug: true, createdAt: true } }),
  ]);
  return [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/hotels`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/destinations`, changeFrequency: "weekly", priority: 0.8 },
    { url: `${base}/tours`, changeFrequency: "weekly", priority: 0.8 },
    ...countries.map((c) => ({ url: `${base}/destinations/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...hotels.map((h) => ({ url: `${base}/hotels/${h.id}`, lastModified: h.createdAt, changeFrequency: "weekly" as const, priority: 0.7 })),
    ...tours.map((t) => ({ url: `${base}/tours/${t.slug}`, lastModified: t.createdAt, changeFrequency: "weekly" as const, priority: 0.7 })),
  ];
}
