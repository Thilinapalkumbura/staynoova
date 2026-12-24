import type { Metadata } from "next";
import { openGraph } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requestTour } from "@/actions/tours";
import { MapView, type MapMarker } from "@/components/map";
import { JsonLd } from "@/components/JsonLd";
import { TourRequestForm } from "@/components/TourRequestForm";
import { prisma } from "@/lib/db";
import { addDays, parseJsonArray, plural, stars, toDay, todayUTC } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const t = await prisma.itinerary.findUnique({ where: { slug }, select: { title: true, summary: true, images: true, published: true } });
  if (!t) return { title: "Tour not found" };
  const image = parseJsonArray(t.images)[0];
  return {
    title: t.title,
    description: t.summary,
    alternates: { canonical: `/tours/${slug}` },
    openGraph: openGraph({ title: t.title, description: t.summary, images: image ? [image] : [] }),
    ...(t.published ? {} : { robots: { index: false } }),
  };
}

export default async function TourPage({ params }: Props) {
  const { slug } = await params;
  const user = await getCurrentUser();
  const tour = await prisma.itinerary.findUnique({
    where: { slug },
    include: {
      country: true,
      days: {
        orderBy: { day: "asc" },
        include: {
          listing: { select: { id: true, title: true, stars: true, city: true, images: true, latitude: true, longitude: true } },
        },
      },
    },
  });
  // Unpublished tours are visible to admins only (for previewing).
  if (!tour || (!tour.published && user?.role !== "admin")) notFound();

  const images = parseJsonArray(tour.images);
  const highlights = parseJsonArray(tour.highlights);
  const included = parseJsonArray(tour.included);
  const today = toDay(todayUTC());
  const departureDates = parseJsonArray(tour.departures).filter((d) => d > today);
  const taken = departureDates.length
    ? await prisma.tourBooking.groupBy({
        by: ["startDate"],
        where: { itineraryId: tour.id, status: { in: ["pending", "confirmed"] }, startDate: { in: departureDates.map((d) => new Date(`${d}T00:00:00Z`)) } },
        _sum: { travelers: true },
      })
    : [];
  const departures = departureDates.map((d) => ({
    date: d,
    seatsLeft: tour.maxGroupSize - (taken.find((t) => toDay(t.startDate) === d)?._sum.travelers ?? 0),
  }));

  // Route map: one stop per hotel, merging consecutive nights at the same hotel ("Days 4–5").
  const stops: (MapMarker & { from: number; to: number })[] = [];
  for (const d of tour.days) {
    const h = d.listing;
    if (!h || h.latitude === null || h.longitude === null) continue;
    const last = stops.at(-1);
    if (last && last.id === h.id) {
      last.to = d.day;
      continue;
    }
    stops.push({ id: h.id, lat: h.latitude, lng: h.longitude, label: "", title: h.title, subtitle: d.city, href: `/hotels/${h.id}`, from: d.day, to: d.day });
  }
  const routeMarkers: MapMarker[] = stops.map((s) => ({
    ...s,
    label: s.from === s.to ? String(s.from) : `${s.from}–${s.to}`,
    subtitle: `${s.from === s.to ? `Day ${s.from}` : `Days ${s.from}–${s.to}`} · ${s.subtitle}`,
  }));

  return (
    <article className="mx-auto max-w-6xl pt-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "TouristTrip",
          name: tour.title,
          description: tour.summary,
          image: images.slice(0, 4),
          touristType: "Leisure",
          itinerary: {
            "@type": "ItemList",
            itemListElement: tour.days.map((d) => ({ "@type": "ListItem", position: d.day, name: d.title, description: d.description })),
          },
          offers: { "@type": "Offer", price: tour.pricePerPerson, priceCurrency: "USD" },
        }}
      />
      <nav className="mb-3 text-sm text-gray-500">
        <Link href="/tours" className="hover:underline">
          Tours
        </Link>{" "}
        ›{" "}
        <Link href={`/destinations/${tour.country.slug}`} className="hover:underline">
          {tour.country.name}
        </Link>
      </nav>
      {!tour.published && (
        <p className="mb-4 rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-800">Draft — only admins can see this tour.</p>
      )}
      <h1 className="text-2xl font-semibold sm:text-3xl">{tour.title}</h1>
      <p className="mt-1 text-gray-600">
        {plural(tour.days.length, "day")} · {tour.country.name}
      </p>

      <div className="mt-6 grid h-[280px] grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-2xl sm:h-[400px]">
        {images.slice(0, 4).map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt={i === 0 ? tour.title : ""}
            className={`h-full w-full bg-gray-100 object-cover ${
              i === 0 ? "col-span-4 row-span-2 md:col-span-2" : i === 1 ? "hidden md:col-span-2 md:block" : "hidden md:block"
            }`}
          />
        ))}
      </div>

      <div className="mt-10 grid gap-12 lg:grid-cols-[1fr_360px]">
        <div className="min-w-0">
          <p className="whitespace-pre-line leading-relaxed text-gray-700">{tour.description}</p>

          {highlights.length > 0 && (
            <section className="mt-8">
              <h2 className="mb-3 text-xl font-semibold">Highlights</h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {highlights.map((h) => (
                  <li key={h} className="flex gap-2">
                    <span className="text-rose-600">★</span>
                    {h}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {routeMarkers.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 text-xl font-semibold">Route</h2>
              <MapView markers={routeMarkers} route className="h-96" />
            </section>
          )}

          <section className="mt-10">
            <h2 className="mb-5 text-xl font-semibold">Day-by-day itinerary</h2>
            <ol className="relative space-y-6 border-l-2 border-rose-100 pl-6">
              {tour.days.map((d) => (
                <li key={d.id} className="relative">
                  <span className="absolute -left-[37px] flex h-7 w-7 items-center justify-center rounded-full bg-rose-600 text-xs font-bold text-white">
                    {d.day}
                  </span>
                  <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                    Day {d.day}
                    {d.city && ` · ${d.city}`}
                  </p>
                  <h3 className="font-semibold">{d.title}</h3>
                  {d.description && <p className="mt-1 text-gray-700">{d.description}</p>}
                  {d.listing && (
                    <Link
                      href={`/hotels/${d.listing.id}`}
                      className="mt-3 flex items-center gap-3 rounded-xl border border-gray-200 p-2 pr-4 hover:border-gray-400 sm:inline-flex"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={parseJsonArray(d.listing.images)[0]} alt="" className="h-12 w-16 rounded-lg bg-gray-100 object-cover" />
                      <span className="text-sm">
                        <span className="block text-xs text-gray-500">Overnight</span>
                        <span className="font-medium">{d.listing.title}</span>{" "}
                        <span className="text-amber-500">{stars(d.listing.stars)}</span>
                      </span>
                    </Link>
                  )}
                </li>
              ))}
            </ol>
          </section>

          {included.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 text-xl font-semibold">What&apos;s included</h2>
              <ul className="space-y-2">
                {included.map((x) => (
                  <li key={x} className="flex gap-2">
                    <span className="text-green-600">✓</span>
                    {x}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside>
          <div className="lg:sticky lg:top-24">
            <TourRequestForm
              action={requestTour.bind(null, tour.id)}
              pricePerPerson={tour.pricePerPerson}
              days={tour.days.length}
              minDate={toDay(addDays(todayUTC(), 1))}
              maxGroupSize={tour.maxGroupSize}
              departures={departures}
            />
          </div>
        </aside>
      </div>
    </article>
  );
}
