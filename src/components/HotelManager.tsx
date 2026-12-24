import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addBlock,
  addHotelStaff,
  addRate,
  deleteBlock,
  deleteHotel,
  deleteRate,
  deleteRoom,
  removeHotelStaff,
  saveHotel,
  saveRoom,
} from "@/actions/hotels";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { prisma } from "@/lib/db";
import { fmtShortDate, money, parseJsonArray, plural, todayUTC } from "@/lib/format";
import { canManage } from "@/lib/listings";
import { ActionButton } from "./ActionButton";
import { HotelForm } from "./forms/HotelForm";
import { BlockForm, RateForm, StaffForm } from "./forms/RateBlockForms";
import { RoomForm } from "./forms/RoomForm";

/** Create (hotelId = null) or edit a hotel and its rooms. Shared by the host and admin areas. */
export async function HotelManager({
  area,
  hotelId,
  user,
  flash,
}: {
  area: "host" | "admin";
  hotelId: string | null;
  user: { id: string; role: string };
  flash?: string;
}) {
  const isAdmin = user.role === "admin" && area === "admin";
  const [hotel, countries, hosts] = await Promise.all([
    hotelId
      ? prisma.listing.findUnique({
          where: { id: hotelId },
          include: {
            rooms: {
              orderBy: { pricePerNight: "asc" },
              include: {
                rates: { where: { endDate: { gt: todayUTC() } }, orderBy: { startDate: "asc" } },
                blocks: { where: { endDate: { gt: todayUTC() } }, orderBy: { startDate: "asc" } },
                _count: {
                  select: { bookings: { where: { status: { in: ACTIVE_STATUSES }, checkOut: { gt: todayUTC() } } } },
                },
              },
            },
            staff: { include: { user: { select: { name: true, email: true } } }, orderBy: { createdAt: "asc" } },
          },
        })
      : null,
    prisma.country.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    isAdmin ? prisma.user.findMany({ select: { id: true, name: true, email: true }, orderBy: { name: "asc" } }) : undefined,
  ]);
  if (hotelId && (!hotel || !canManage(user, hotel))) notFound();

  const back = area === "admin" ? "/admin/hotels" : "/host";

  return (
    <div className="max-w-3xl">
      <Link href={back} className="text-sm underline">
        ← {area === "admin" ? "All hotels" : "Host dashboard"}
      </Link>
      <div className="mb-8 mt-3 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">{hotel ? hotel.title : "Add a hotel"}</h1>
        {hotel && (
          <Link href={`/hotels/${hotel.id}`} className="text-sm font-medium underline">
            View public page
          </Link>
        )}
      </div>
      {flash && <p className="mb-6 rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{flash}</p>}

      <HotelForm
        action={saveHotel.bind(null, area, hotel?.id ?? null)}
        countries={countries}
        hosts={hosts}
        submitLabel={hotel ? "Save hotel" : "Create hotel and add rooms"}
        initial={
          hotel
            ? {
                hostId: hotel.hostId,
                title: hotel.title,
                description: hotel.description,
                countryId: hotel.countryId,
                city: hotel.city,
                category: hotel.category,
                address: hotel.address,
                stars: String(hotel.stars),
                checkInTime: hotel.checkInTime,
                checkOutTime: hotel.checkOutTime,
                cancellationPolicy: hotel.cancellationPolicy,
                latitude: hotel.latitude?.toString() ?? "",
                longitude: hotel.longitude?.toString() ?? "",
                images: parseJsonArray(hotel.images).join("\n"),
                amenities: parseJsonArray(hotel.amenities),
              }
            : { hostId: user.id, countryId: "", category: "", stars: "3", amenities: [] }
        }
      />

      {hotel && (
        <>
          <section id="rooms" className="mt-14 scroll-mt-24">
            <h2 className="text-xl font-semibold">Rooms</h2>
            <p className="mb-4 text-sm text-gray-600">
              Each room type has its own price, capacity and number of rooms. Guests book a room type.
            </p>
            {hotel.rooms.length === 0 && (
              <p className="mb-4 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800">
                Add at least one room so guests can book this hotel.
              </p>
            )}
            <ul className="space-y-3">
              {hotel.rooms.map((r) => (
                <li key={r.id} className="rounded-2xl border border-gray-200">
                  <details>
                    <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <p className="font-semibold">{r.name}</p>
                        <p className="text-sm text-gray-600">
                          {money(r.pricePerNight)}/night · up to {plural(r.capacity, "guest")} · {plural(r.quantity, "room")} ·{" "}
                          {plural(r._count.bookings, "upcoming booking")}
                        </p>
                      </div>
                      <span className="text-sm font-medium underline">Edit</span>
                    </summary>
                    <div className="border-t border-gray-100 p-4">
                      <RoomForm
                        action={saveRoom.bind(null, hotel.id, r.id)}
                        submitLabel="Save room"
                        initial={{
                          name: r.name,
                          description: r.description,
                          beds: r.beds,
                          pricePerNight: String(r.pricePerNight),
                          capacity: String(r.capacity),
                          quantity: String(r.quantity),
                          images: parseJsonArray(r.images).join("\n"),
                        }}
                      />
                      <div className="mt-6 border-t border-gray-100 pt-4">
                        <h4 className="text-sm font-semibold">Seasonal prices</h4>
                        <p className="mb-3 text-xs text-gray-500">Override the base price for specific dates (e.g. high season, holidays).</p>
                        {r.rates.length > 0 && (
                          <ul className="mb-3 space-y-1 text-sm">
                            {r.rates.map((rate) => (
                              <li key={rate.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-1.5">
                                <span>
                                  {fmtShortDate(rate.startDate)} – {fmtShortDate(rate.endDate)}: <strong>{money(rate.pricePerNight)}</strong>/night
                                  {rate.label && <span className="text-gray-500"> · {rate.label}</span>}
                                </span>
                                <ActionButton action={deleteRate.bind(null, rate.id)} label="Remove" variant="danger" />
                              </li>
                            ))}
                          </ul>
                        )}
                        <RateForm action={addRate.bind(null, r.id)} />
                      </div>
                      <div className="mt-6 border-t border-gray-100 pt-4">
                        <h4 className="text-sm font-semibold">Blocked dates</h4>
                        <p className="mb-3 text-xs text-gray-500">Close rooms for maintenance or bookings made outside Staynoova.</p>
                        {r.blocks.length > 0 && (
                          <ul className="mb-3 space-y-1 text-sm">
                            {r.blocks.map((b) => (
                              <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-gray-50 px-3 py-1.5">
                                <span>
                                  {fmtShortDate(b.startDate)} – {fmtShortDate(b.endDate)}: {plural(b.rooms, "room")} closed
                                  {b.note && <span className="text-gray-500"> · {b.note}</span>}
                                </span>
                                <ActionButton action={deleteBlock.bind(null, b.id)} label="Reopen" />
                              </li>
                            ))}
                          </ul>
                        )}
                        <BlockForm action={addBlock.bind(null, r.id)} max={r.quantity} />
                      </div>
                      <div className="mt-6 border-t border-gray-100 pt-4">
                        <ActionButton
                          action={deleteRoom.bind(null, r.id)}
                          label="Delete room type"
                          variant="danger"
                          confirmText={`Delete “${r.name}”?`}
                        />
                      </div>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
            <div className="mt-6 rounded-2xl border border-dashed border-gray-300 p-5">
              <h3 className="mb-4 font-semibold">+ Add a room type</h3>
              <RoomForm action={saveRoom.bind(null, hotel.id, null)} submitLabel="Add room" initial={{}} resetOnSuccess />
            </div>
          </section>

          <section id="staff" className="mt-14 scroll-mt-24">
            <h2 className="text-xl font-semibold">Hotel staff</h2>
            <p className="mb-4 mt-1 text-sm text-gray-600">
              Staff such as reception can answer booking requests, cancel bookings and message guests for this hotel. They
              can&apos;t change the hotel, its rooms or prices, or see your payouts.
            </p>
            {hotel.staff.length > 0 && (
              <ul className="mb-4 divide-y divide-gray-100 rounded-2xl border border-gray-200">
                {hotel.staff.map((m) => (
                  <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span>
                      <span className="font-medium">{m.user.name}</span> <span className="text-gray-500">{m.user.email}</span>
                    </span>
                    <ActionButton
                      action={removeHotelStaff.bind(null, m.id)}
                      label="Remove"
                      variant="danger"
                      confirmText={`Remove ${m.user.name} from this hotel's staff?`}
                    />
                  </li>
                ))}
              </ul>
            )}
            <StaffForm action={addHotelStaff.bind(null, hotel.id)} />
          </section>

          <section className="mt-14 rounded-2xl border border-red-200 p-5">
            <h2 className="font-semibold text-red-700">Delete hotel</h2>
            <p className="mb-3 text-sm text-gray-600">
              Removes the hotel, its rooms, past bookings and reviews. Hotels with upcoming bookings can&apos;t be deleted.
            </p>
            <ActionButton
              action={deleteHotel.bind(null, area, hotel.id)}
              label="Delete this hotel"
              variant="danger"
              confirmText={`Delete “${hotel.title}” permanently?`}
            />
          </section>
        </>
      )}
    </div>
  );
}
