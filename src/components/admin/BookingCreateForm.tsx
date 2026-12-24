"use client";

import { useActionState } from "react";
import { adminCreateBooking } from "@/actions/admin";
import { money } from "@/lib/format";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";

export function BookingCreateForm({
  users,
  hotels,
}: {
  users: { id: string; name: string; email: string }[];
  hotels: { title: string; city: string; rooms: { id: string; name: string; capacity: number; pricePerNight: number }[] }[];
}) {
  const [state, action] = useActionState(adminCreateBooking, undefined);

  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
      <div className="lg:col-span-2">
        <Field label="Guest" name="userId">
          <select id="userId" name="userId" defaultValue="" className={inputClass} required>
            <option value="" disabled>
              Choose a guest…
            </option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email})
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="lg:col-span-4">
        <Field label="Hotel room" name="roomId">
          <select id="roomId" name="roomId" defaultValue="" className={inputClass} required>
            <option value="" disabled>
              Choose a hotel and room type…
            </option>
            {hotels
              .filter((h) => h.rooms.length > 0)
              .map((h) => (
                <optgroup key={h.title + h.city} label={`${h.title} · ${h.city}`}>
                  {h.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} — sleeps {r.capacity}, {money(r.pricePerNight)}/night
                    </option>
                  ))}
                </optgroup>
              ))}
          </select>
        </Field>
      </div>
      <Field label="Check-in" name="checkIn">
        <input id="checkIn" name="checkIn" type="date" className={inputClass} required />
      </Field>
      <Field label="Check-out" name="checkOut">
        <input id="checkOut" name="checkOut" type="date" className={inputClass} required />
      </Field>
      <Field label="Rooms" name="rooms">
        <input id="rooms" name="rooms" type="number" min={1} defaultValue={1} className={inputClass} required />
      </Field>
      <Field label="Guests" name="guests">
        <input id="guests" name="guests" type="number" min={1} defaultValue={2} className={inputClass} required />
      </Field>
      <div className="flex items-end gap-4 sm:col-span-2">
        <SubmitButton variant="dark" pendingText="Creating…">
          Create booking
        </SubmitButton>
      </div>
      {(state?.error || state?.ok) && (
        <p className={`text-sm sm:col-span-2 lg:col-span-6 ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}
