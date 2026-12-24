"use client";

import { useActionState, useState } from "react";
import { requestBooking } from "@/actions/bookings";
import { MAX_ROOMS_PER_BOOKING } from "@/lib/constants";
import { plural } from "@/lib/format";
import { usePrice } from "./Currency";
import { SubmitButton } from "./SubmitButton";

/** Booking request form for one room type. Dates come from the page's availability search. */
export function RoomReserve({
  roomId,
  stayTotal,
  seasonal = false,
  capacity,
  available,
  nights,
  checkIn,
  checkOut,
  guests,
}: {
  roomId: string;
  /** Price of one room for the whole stay (includes seasonal prices). */
  stayTotal: number;
  seasonal?: boolean;
  capacity: number;
  /** Rooms free for the chosen dates, or null when no dates are chosen. */
  available: number | null;
  nights: number;
  checkIn: string;
  checkOut: string;
  guests: number;
}) {
  const [state, action] = useActionState(requestBooking, undefined);
  const money = usePrice();
  const max = Math.min(available ?? 0, MAX_ROOMS_PER_BOOKING);
  const [rooms, setRooms] = useState(Math.min(Math.max(1, Math.ceil(guests / capacity)), Math.max(1, max)));

  if (available === null) {
    return <p className="text-sm text-gray-500">Choose dates above to see availability.</p>;
  }
  if (available === 0) {
    return <p className="text-sm font-medium text-red-600">Sold out for your dates</p>;
  }

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="roomId" value={roomId} />
      <input type="hidden" name="checkIn" value={checkIn} />
      <input type="hidden" name="checkOut" value={checkOut} />
      <div className="flex items-center gap-2">
        <label className="text-sm">
          <span className="sr-only">Rooms</span>
          <select
            name="rooms"
            value={rooms}
            onChange={(e) => setRooms(Number(e.target.value))}
            className="rounded-lg border border-gray-300 px-2 py-2 text-sm"
          >
            {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {plural(n, "room")}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="sr-only">Guests</span>
          <select name="guests" defaultValue={Math.min(guests, capacity * rooms)} key={rooms} className="rounded-lg border border-gray-300 px-2 py-2 text-sm">
            {Array.from({ length: capacity * rooms }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {plural(n, "guest")}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="text-sm">
        <span className="font-semibold">{money(stayTotal * rooms)}</span>{" "}
        <span className="text-gray-500">
          for {plural(nights, "night")}
          {rooms > 1 && `, ${rooms} rooms`}
        </span>
        {seasonal && <span className="block text-xs text-gray-500">Includes seasonal prices</span>}
      </p>
      {available <= 3 && <p className="text-xs font-medium text-amber-700">Only {available} left!</p>}
      <SubmitButton pendingText="Sending…" className="w-full text-sm">
        Request to book
      </SubmitButton>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
    </form>
  );
}
