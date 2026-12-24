import type { Metadata } from "next";
import { openGraph } from "@/lib/seo";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createReview } from "@/actions/reviews";
import { FavoriteButton } from "@/components/FavoriteButton";
import { JsonLd } from "@/components/JsonLd";
import { MapView } from "@/components/map";
import { ReviewForm } from "@/components/ReviewForm";
import { RoomReserve } from "@/components/RoomReserve";
import { priceFormatter } from "@/lib/currency-server";
import { prisma } from "@/lib/db";
import { fmtDate, fmtShortDate, nightsBetween, parseJsonArray, plural, stars, toDay } from "@/lib/format";
import { expireStaleRequests } from "@/lib/housekeeping";
import { canManage, canReview, roomAvailability } from "@/lib/listings";
import { deadlineText, policyOf } from "@/lib/policies";
import { stayPrice } from "@/lib/pricing";
import { parseDates, type RawParams } from "@/lib/search";
import { getCurrentUser } from "@/lib/session";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<RawParams> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const hotel = await prisma.listing.findUnique({
    where: { id },
    select: { title: true, description: true, city: true, images: true, country: { select: { name: true } } },
  });
  if (!hotel) return { title: "Hotel not found" };
  const description = `${hotel.city}, ${hotel.country.name}. ${hotel.description}`.slice(0, 160);
  const image = parseJsonArray(hotel.images)[0];
  return {
    title: `${hotel.title}, ${hotel.city}`,
    description,
    alternates: { canonical: `/hotels/${id}` },
    openGraph: openGraph({ title: hotel.title, description, images: image ? [image] : [] }),
  };
}

export default async function HotelPage({ params, searchParams }: Props) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await getCurrentUser();
  const money = await priceFormatter();
  await expireStaleRequests();

  const hotel = await prisma.listing.findUnique({
    where: { id },
    include: {
      country: true,
      host: { select: { id: true, name: true } },
      rooms: { orderBy: { pricePerNight: "asc" }, include: { rates: true } },
      reviews: { include: { user: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      itineraryDays: {
        where: { itinerary: { published: true } },
        select: { itinerary: { select: { slug: true, title: true } } },
      },
    },
  });
  if (!hotel) notFound();

  const { checkIn, checkOut } = parseDates(sp);
  const guests = Math.max(1, Number(sp.guests) || 2);
  const nights = checkIn && checkOut ? nightsBetween(checkIn, checkOut) : 0;
  const availability = checkIn && checkOut ? await roomAvailability(prisma, hotel.rooms, checkIn, checkOut) : null;

  const images = parseJsonArray(hotel.images);
  const amenities = parseJsonArray(hotel.amenities);
  const manager = user ? canManage(user, hotel) : false;
  const isOwnHotel = user?.id === hotel.hostId;
  const [saved, reviewable] = user
    ? await Promise.all([
        prisma.favorite.findUnique({ where: { userId_listingId: { userId: user.id, listingId: id } } }).then(Boolean),
        canReview(user.id, id),
      ])
    : [false, false];
  const count = hotel.reviews.length;
  const rating = count ? hotel.reviews.reduce((s, r) => s + r.rating, 0) / count : null;
  const tours = [...new Map(hotel.itineraryDays.map((d) => [d.itinerary.slug, d.itinerary])).values()];

  return (
    <article className="mx-auto max-w-6xl pt-6">
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Hotel",
          name: hotel.title,
          description: hotel.description,
          image: images.slice(0, 5),
          starRating: { "@type": "Rating", ratingValue: hotel.stars },
          address: { "@type": "PostalAddress", streetAddress: hotel.address || undefined, addressLocality: hotel.city, addressCountry: hotel.country.name },
          ...(hotel.latitude !== null && hotel.longitude !== null
            ? { geo: { "@type": "GeoCoordinates", latitude: hotel.latitude, longitude: hotel.longitude } }
            : {}),
          checkinTime: hotel.checkInTime,
          checkoutTime: hotel.checkOutTime,
          amenityFeature: amenities.map((a) => ({ "@type": "LocationFeatureSpecification", name: a, value: true })),
          ...(rating !== null ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rating.toFixed(1), reviewCount: count } } : {}),
          ...(hotel.rooms.length ? { priceRange: `from $${Math.min(...hotel.rooms.map((r) => r.pricePerNight))} per night` } : {}),
        }}
      />
      <nav className="mb-3 text-sm text-gray-500">
        <Link href="/destinations" className="hover:underline">
          Destinations
        </Link>{" "}
        ›{" "}
        <Link href={`/destinations/${hotel.country.slug}`} className="hover:underline">
          {hotel.country.name}
        </Link>{" "}
        ›{" "}
        <Link href={`/hotels?q=${encodeURIComponent(hotel.city)}&country=${hotel.country.slug}`} className="hover:underline">
          {hotel.city}
        </Link>
      </nav>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-amber-500" aria-label={`${hotel.stars} star hotel`}>
            {stars(hotel.stars)} <span className="ml-1 text-xs text-gray-500">{hotel.category}</span>
          </p>
          <h1 className="text-2xl font-semibold sm:text-3xl">{hotel.title}</h1>
          <p className="mt-1 text-sm text-gray-600">
            {hotel.address ? `${hotel.address}, ` : `${hotel.city}, `}
            {hotel.country.name}
            {rating !== null && (
              <>
                {" "}
                ·{" "}
                <a href="#reviews" className="font-medium text-gray-900 underline">
                  ★ {rating.toFixed(1)} ({plural(count, "review")})
                </a>
              </>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {manager && (
            <Link
              href={user?.role === "admin" && !isOwnHotel ? `/admin/hotels/${hotel.id}` : `/host/hotels/${hotel.id}`}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium hover:bg-gray-50"
            >
              Manage hotel
            </Link>
          )}
          {!isOwnHotel && <FavoriteButton listingId={hotel.id} initialSaved={saved} variant="inline" />}
        </div>
      </div>

      {/* Gallery */}
      <div className="mt-6 grid h-[300px] grid-cols-4 grid-rows-2 gap-2 overflow-hidden rounded-2xl sm:h-[420px]">
        {images.slice(0, 5).map((src, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={src}
            src={src}
            alt={i === 0 ? hotel.title : ""}
            className={`h-full w-full bg-gray-100 object-cover ${i === 0 ? "col-span-4 row-span-2 md:col-span-2" : "hidden md:block"} ${
              images.length === 1 ? "md:col-span-4" : ""
            }`}
          />
        ))}
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0">
          <section>
            <h2 className="mb-3 text-xl font-semibold">About this hotel</h2>
            <p className="whitespace-pre-line leading-relaxed text-gray-700">{hotel.description}</p>
          </section>

          {/* Availability + rooms */}
          <section id="rooms" className="mt-10 scroll-mt-24">
            <h2 className="mb-4 text-xl font-semibold">Rooms & availability</h2>
            <form action={`/hotels/${hotel.id}#rooms`} className="mb-5 flex flex-wrap items-end gap-3 rounded-2xl bg-gray-50 p-4">
              <label className="text-sm font-medium">
                Check in
                <input type="date" name="checkIn" min={toDay(new Date())} defaultValue={checkIn ? toDay(checkIn) : ""} required className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2" />
              </label>
              <label className="text-sm font-medium">
                Check out
                <input type="date" name="checkOut" min={toDay(new Date())} defaultValue={checkOut ? toDay(checkOut) : ""} required className="mt-1 block rounded-lg border border-gray-300 bg-white px-3 py-2" />
              </label>
              <label className="text-sm font-medium">
                Guests
                <input type="number" name="guests" min={1} max={50} defaultValue={guests} className="mt-1 block w-24 rounded-lg border border-gray-300 bg-white px-3 py-2" />
              </label>
              <button type="submit" className="rounded-lg bg-gray-900 px-5 py-2.5 font-semibold text-white hover:bg-black">
                Check availability
              </button>
              {checkIn && checkOut && (
                <p className="w-full text-sm text-gray-600">
                  Showing prices for {fmtShortDate(checkIn)} – {fmtShortDate(checkOut)} ({plural(nights, "night")}). Booking requests are
                  confirmed by the hotel.
                  {money(1) !== "$1" && " Prices are converted from USD at approximate rates; bookings are made in USD."}
                </p>
              )}
            </form>

            {hotel.rooms.length === 0 ? (
              <p className="text-gray-600">This hotel has no rooms listed yet.</p>
            ) : (
              <ul className="space-y-4">
                {hotel.rooms.map((room) => {
                  const roomImg = parseJsonArray(room.images)[0] ?? images[0];
                  const price = checkIn ? stayPrice(room.pricePerNight, room.rates, checkIn, nights) : null;
                  return (
                    <li key={room.id} className="grid gap-4 rounded-2xl border border-gray-200 p-4 sm:grid-cols-[160px_1fr_220px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={roomImg} alt="" className="h-32 w-full rounded-xl bg-gray-100 object-cover sm:h-full" />
                      <div>
                        <h3 className="font-semibold">{room.name}</h3>
                        <p className="mt-1 text-sm text-gray-600">
                          Sleeps {room.capacity}
                          {room.beds && ` · ${room.beds}`}
                        </p>
                        {room.description && <p className="mt-2 text-sm text-gray-700">{room.description}</p>}
                        <p className="mt-2 text-sm">
                          <span className="font-semibold">{money(room.pricePerNight)}</span> <span className="text-gray-500">/ night</span>
                        </p>
                      </div>
                      <div className="sm:border-l sm:border-gray-100 sm:pl-4">
                        {isOwnHotel ? (
                          <p className="text-sm text-gray-500">This is your hotel.</p>
                        ) : (
                          <RoomReserve
                            roomId={room.id}
                            stayTotal={price?.total ?? room.pricePerNight * nights}
                            seasonal={price?.seasonal}
                            capacity={room.capacity}
                            available={availability ? (availability.get(room.id) ?? 0) : null}
                            nights={nights}
                            checkIn={checkIn ? toDay(checkIn) : ""}
                            checkOut={checkOut ? toDay(checkOut) : ""}
                            guests={guests}
                          />
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-10">
            <h2 className="mb-4 text-xl font-semibold">Facilities</h2>
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {amenities.map((a) => (
                <li key={a} className="flex items-center gap-3">
                  <span className="text-rose-600" aria-hidden>
                    ✓
                  </span>
                  {a}
                </li>
              ))}
            </ul>
          </section>

          {hotel.latitude !== null && hotel.longitude !== null && (
            <section id="location" className="mt-10 scroll-mt-24">
              <h2 className="mb-1 text-xl font-semibold">Location</h2>
              <p className="mb-4 text-sm text-gray-600">
                {hotel.address ? `${hotel.address}, ` : ""}
                {hotel.city}, {hotel.country.name}
              </p>
              <MapView
                className="h-80"
                zoom={14}
                markers={[{ id: hotel.id, lat: hotel.latitude, lng: hotel.longitude, label: "🏨 " + hotel.title, title: hotel.title, subtitle: hotel.address || hotel.city }]}
              />
              <a
                href={`https://www.openstreetmap.org/?mlat=${hotel.latitude}&mlon=${hotel.longitude}#map=16/${hotel.latitude}/${hotel.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 inline-block text-sm underline"
              >
                Open in OpenStreetMap ↗
              </a>
            </section>
          )}

          <section id="reviews" className="mt-10 scroll-mt-24">
            <h2 className="mb-6 text-xl font-semibold">
              {rating !== null ? `★ ${rating.toFixed(1)} · ${plural(count, "review")}` : "No reviews yet"}
            </h2>
            {reviewable && (
              <div className="mb-8">
                <ReviewForm action={createReview.bind(null, hotel.id)} />
              </div>
            )}
            {/* Shown by the page (not the form), so it stays after posting refreshes the page and removes the form. */}
            {user && hotel.reviews.some((r) => r.userId === user.id) && (
              <p className="mb-8 rounded-xl bg-green-50 p-4 text-green-800">Thanks! Your review has been posted.</p>
            )}
            <ul className="grid gap-8 md:grid-cols-2">
              {hotel.reviews.map((r) => (
                <li key={r.id}>
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-800 font-semibold text-white">{r.user.name.charAt(0)}</span>
                    <div>
                      <p className="font-semibold">{r.user.name}</p>
                      <p className="text-sm text-gray-500">{fmtDate(r.createdAt)}</p>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-rose-500" aria-label={`${r.rating} out of 5 stars`}>
                    {"★".repeat(r.rating)}
                    <span className="text-gray-300">{"★".repeat(5 - r.rating)}</span>
                  </p>
                  <p className="mt-1 text-gray-700">{r.comment}</p>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-gray-200 p-5 lg:sticky lg:top-24">
            <h2 className="font-semibold">Good to know</h2>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-gray-600">Check-in</dt>
                <dd>from {hotel.checkInTime}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-600">Check-out</dt>
                <dd>until {hotel.checkOutTime}</dd>
              </div>
              <div>
                <div className="flex justify-between gap-3">
                  <dt className="text-gray-600">Cancellation</dt>
                  <dd className="text-right">{policyOf(hotel.cancellationPolicy).label}</dd>
                </div>
                <dd className="mt-0.5 text-xs text-gray-500">
                  {checkIn ? deadlineText(hotel.cancellationPolicy, checkIn) : policyOf(hotel.cancellationPolicy).text}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-600">Booking</dt>
                <dd>Request, confirmed by hotel</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-gray-600">Hosted by</dt>
                <dd>{hotel.host.name}</dd>
              </div>
            </dl>
            <a href="#rooms" className="mt-4 block rounded-lg bg-rose-600 px-4 py-3 text-center font-semibold text-white hover:bg-rose-700">
              See rooms
            </a>
            {tours.length > 0 && (
              <div className="mt-5 border-t border-gray-100 pt-4">
                <p className="text-sm font-semibold">Part of these tours</p>
                <ul className="mt-2 space-y-1 text-sm">
                  {tours.map((t) => (
                    <li key={t.slug}>
                      <Link href={`/tours/${t.slug}`} className="underline">
                        {t.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </aside>
      </div>
    </article>
  );
}
