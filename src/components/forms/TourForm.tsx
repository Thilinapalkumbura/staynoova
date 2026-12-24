"use client";

import { useActionState, useState } from "react";
import type { FormState, FormValues } from "@/lib/forms";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";
import { ImagesField } from "./ImagesField";

type Day = { key: number; title: string; description: string; city: string; hotel: string };
type HotelOption = { id: string; title: string; city: string; country: string };

let nextKey = 1;

export function TourForm({
  action,
  initial,
  initialDays,
  countries,
  hotels,
  submitLabel,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  initial: FormValues;
  initialDays: Omit<Day, "key">[];
  countries: { id: string; name: string }[];
  hotels: HotelOption[];
  submitLabel: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const [days, setDays] = useState<Day[]>(() =>
    (initialDays.length ? initialDays : [{ title: "", description: "", city: "", hotel: "" }]).map((d) => ({ ...d, key: nextKey++ })),
  );
  const v = state?.values ?? initial;
  const e = state?.fieldErrors ?? {};
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");
  const [countryId, setCountryId] = useState(str("countryId"));
  const countryName = countries.find((c) => c.id === countryId)?.name;
  // Suggest hotels in the tour's country first.
  const sortedHotels = [...hotels].sort(
    (a, b) => Number(b.country === countryName) - Number(a.country === countryName) || a.title.localeCompare(b.title),
  );

  const update = (key: number, patch: Partial<Day>) => setDays((ds) => ds.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  const move = (i: number, dir: -1 | 1) =>
    setDays((ds) => {
      const j = i + dir;
      if (j < 0 || j >= ds.length) return ds;
      const copy = [...ds];
      [copy[i], copy[j]] = [copy[j], copy[i]];
      return copy;
    });

  return (
    <form action={formAction} className="space-y-8" noValidate>
      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Tour details</h2>
        <Field label="Title" name="title" errors={e.title}>
          <input id="title" name="title" defaultValue={str("title")} className={inputClass} placeholder="Classic Sri Lanka in 7 Days" />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Country" name="countryId" errors={e.countryId}>
            <select
              id="countryId"
              name="countryId"
              value={countryId}
              onChange={(ev) => setCountryId(ev.target.value)}
              className={inputClass}
            >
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
          <Field label="Price per person ($)" name="pricePerPerson" errors={e.pricePerPerson}>
            <input id="pricePerPerson" name="pricePerPerson" type="number" min={1} defaultValue={str("pricePerPerson")} className={inputClass} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
          <Field label="Max group size" name="maxGroupSize" errors={e.maxGroupSize} hint="Travelers per departure date.">
            <input id="maxGroupSize" name="maxGroupSize" type="number" min={1} defaultValue={str("maxGroupSize") || "12"} className={inputClass} />
          </Field>
          <Field
            label="Fixed departure dates (optional)"
            name="departures"
            errors={e.departures}
            hint="One date per line (YYYY-MM-DD). Leave empty to let customers pick any date."
          >
            <textarea id="departures" name="departures" rows={3} defaultValue={str("departures")} className={`${inputClass} font-mono text-sm`} placeholder="2027-03-01" />
          </Field>
        </div>
        <Field label="Short summary" name="summary" errors={e.summary} hint="Shown on tour cards.">
          <input id="summary" name="summary" defaultValue={str("summary")} className={inputClass} />
        </Field>
        <Field label="Full description" name="description" errors={e.description}>
          <textarea id="description" name="description" rows={4} defaultValue={str("description")} className={inputClass} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Highlights" name="highlights" hint="One per line.">
            <textarea id="highlights" name="highlights" rows={4} defaultValue={str("highlights")} className={inputClass} />
          </Field>
          <Field label="What's included" name="included" hint="One per line.">
            <textarea id="included" name="included" rows={4} defaultValue={str("included")} className={inputClass} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="published" defaultChecked={str("published") === "on"} className="h-4 w-4 accent-rose-600" />
          Published (visible to customers)
        </label>
      </section>

      <ImagesField defaultUrls={str("images")} errors={e.images} />

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Day-by-day plan</h2>
          <span className="text-sm text-gray-500">{days.length} days</span>
        </div>
        {e.days?.map((msg) => (
          <p key={msg} className="mb-2 text-sm text-red-600">
            {msg}
          </p>
        ))}
        <ol className="space-y-3">
          {days.map((d, i) => (
            <li key={d.key} className="rounded-2xl border border-gray-200 p-4">
              <div className="mb-3 flex items-center justify-between">
                <span className="rounded-full bg-gray-900 px-3 py-1 text-xs font-semibold text-white">Day {i + 1}</span>
                <div className="flex gap-1 text-sm">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="rounded px-2 py-1 hover:bg-gray-100 disabled:opacity-30" aria-label="Move up">
                    ↑
                  </button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === days.length - 1} className="rounded px-2 py-1 hover:bg-gray-100 disabled:opacity-30" aria-label="Move down">
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => setDays((ds) => ds.filter((x) => x.key !== d.key))}
                    disabled={days.length === 1}
                    className="rounded px-2 py-1 text-red-600 hover:bg-red-50 disabled:opacity-30"
                  >
                    Remove
                  </button>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <input name="dayTitle" value={d.title} onChange={(ev) => update(d.key, { title: ev.target.value })} placeholder="Title, e.g. Train to Ella" className={inputClass} />
                <input name="dayCity" value={d.city} onChange={(ev) => update(d.key, { city: ev.target.value })} placeholder="City / area" className={inputClass} />
              </div>
              <textarea
                name="dayDescription"
                value={d.description}
                onChange={(ev) => update(d.key, { description: ev.target.value })}
                rows={2}
                placeholder="What happens on this day"
                className={`${inputClass} mt-3`}
              />
              <select name="dayHotel" value={d.hotel} onChange={(ev) => update(d.key, { hotel: ev.target.value })} className={`${inputClass} mt-3`}>
                <option value="">No hotel for this night</option>
                {sortedHotels.map((h) => (
                  <option key={h.id} value={h.id}>
                    {h.title} — {h.city}, {h.country}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setDays((ds) => [...ds, { key: nextKey++, title: "", description: "", city: "", hotel: "" }])}
          className="mt-3 rounded-lg border border-dashed border-gray-400 px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          + Add day
        </button>
      </section>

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
