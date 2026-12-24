"use client";

import { useActionState } from "react";
import { AMENITIES, CATEGORIES } from "@/lib/constants";
import { POLICIES } from "@/lib/policies";
import type { FormState, FormValues } from "@/lib/forms";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";
import { MapPicker } from "../map";
import { ImagesField } from "./ImagesField";

type Option = { id: string; name: string; email?: string };

export function HotelForm({
  action,
  initial,
  countries,
  hosts,
  submitLabel,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  initial: FormValues;
  countries: Option[];
  /** Admin only: choose which user hosts the hotel. */
  hosts?: Option[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  // After a failed submit, show what was typed rather than the original values.
  const v = state?.values ?? initial;
  const e = state?.fieldErrors ?? {};
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const amenities = Array.isArray(v.amenities) ? v.amenities : [];

  return (
    <form action={formAction} className="space-y-8" noValidate>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Hotel details</h2>
        {hosts && (
          <Field label="Host (hotel owner)" name="hostId" errors={e.hostId}>
            <select id="hostId" name="hostId" defaultValue={str("hostId")} className={inputClass}>
              <option value="" disabled>
                Choose a host…
              </option>
              {hosts.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.name} ({h.email})
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Hotel name" name="title" errors={e.title}>
          <input id="title" name="title" defaultValue={str("title")} className={inputClass} placeholder="Grand Lake Hotel" />
        </Field>
        <Field label="Description" name="description" errors={e.description}>
          <textarea id="description" name="description" rows={5} defaultValue={str("description")} className={inputClass} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Country" name="countryId" errors={e.countryId}>
            <select id="countryId" name="countryId" defaultValue={str("countryId")} className={inputClass}>
              <option value="" disabled>
                Choose…
              </option>
              {countries.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="City" name="city" errors={e.city}>
            <input id="city" name="city" defaultValue={str("city")} className={inputClass} />
          </Field>
          <Field label="Type" name="category" errors={e.category}>
            <select id="category" name="category" defaultValue={str("category")} className={inputClass}>
              <option value="" disabled>
                Choose…
              </option>
              {CATEGORIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Address" name="address" errors={e.address}>
          <input id="address" name="address" defaultValue={str("address")} className={inputClass} />
        </Field>
        <div className="grid grid-cols-3 gap-4">
          <Field label="Star rating" name="stars" errors={e.stars}>
            <select id="stars" name="stars" defaultValue={str("stars") || "3"} className={inputClass}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} star{n > 1 ? "s" : ""}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Check-in from" name="checkInTime" errors={e.checkInTime}>
            <input id="checkInTime" name="checkInTime" type="time" defaultValue={str("checkInTime") || "14:00"} className={inputClass} />
          </Field>
          <Field label="Check-out by" name="checkOutTime" errors={e.checkOutTime}>
            <input id="checkOutTime" name="checkOutTime" type="time" defaultValue={str("checkOutTime") || "12:00"} className={inputClass} />
          </Field>
        </div>
        <Field label="Cancellation policy" name="cancellationPolicy" errors={e.cancellationPolicy}>
          <select id="cancellationPolicy" name="cancellationPolicy" defaultValue={str("cancellationPolicy") || "flexible"} className={inputClass}>
            {Object.entries(POLICIES).map(([k, p]) => (
              <option key={k} value={k}>
                {p.label} — {p.text}
              </option>
            ))}
          </select>
        </Field>
      </section>

      <MapPicker latitude={str("latitude")} longitude={str("longitude")} errors={e.location} />

      <ImagesField defaultUrls={str("images")} errors={e.images} />

      <fieldset>
        <legend className="mb-3 text-lg font-semibold">Facilities</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {AMENITIES.map((a) => (
            <label key={a} className="flex items-center gap-2 rounded-lg border border-gray-200 px-3 py-2 text-sm has-[:checked]:border-gray-900">
              <input type="checkbox" name="amenities" value={a} defaultChecked={amenities.includes(a)} className="accent-rose-600" />
              {a}
            </label>
          ))}
        </div>
      </fieldset>

      {state?.error && (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </p>
      )}
      <SubmitButton pendingText="Saving…" variant="dark" className="w-full sm:w-auto sm:px-8">
        {submitLabel}
      </SubmitButton>
    </form>
  );
}
