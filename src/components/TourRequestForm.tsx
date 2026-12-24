"use client";

import { useActionState, useState } from "react";
import { MAX_TRAVELERS } from "@/lib/constants";
import type { FormState } from "@/lib/forms";
import { fmtDate, parseDay, plural } from "@/lib/format";
import { inputClass } from "./Field";
import { usePrice } from "./Currency";
import { SubmitButton } from "./SubmitButton";

export function TourRequestForm({
  action,
  pricePerPerson,
  days,
  minDate,
  maxGroupSize,
  departures,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  pricePerPerson: number;
  days: number;
  minDate: string;
  maxGroupSize: number;
  /** Fixed departures with places left; empty = any date. */
  departures: { date: string; seatsLeft: number }[];
}) {
  const [state, formAction] = useActionState(action, undefined);
  const money = usePrice();
  const [travelers, setTravelers] = useState(2);
  const open = departures.filter((d) => d.seatsLeft > 0);
  const [date, setDate] = useState(open[0]?.date ?? "");
  const seats = departures.length ? (departures.find((d) => d.date === date)?.seatsLeft ?? 0) : maxGroupSize;
  const maxTravelers = Math.max(1, Math.min(MAX_TRAVELERS, seats));
  const count = Math.min(travelers, maxTravelers);

  return (
    <div className="rounded-2xl border border-gray-200 p-6 shadow-xl">
      <p>
        <span className="text-2xl font-semibold">{money(pricePerPerson)}</span> / person
      </p>
      <p className="text-sm text-gray-500">
        {plural(days, "day")} · groups of up to {maxGroupSize}
      </p>
      <form action={formAction} className="mt-5 space-y-3">
        {departures.length > 0 ? (
          <label className="block text-sm font-medium">
            Departure date
            <select name="startDate" value={date} onChange={(e) => setDate(e.target.value)} required className={`${inputClass} mt-1`}>
              {departures.map((d) => (
                <option key={d.date} value={d.date} disabled={d.seatsLeft <= 0}>
                  {fmtDate(parseDay(d.date)!)} — {d.seatsLeft > 0 ? `${plural(d.seatsLeft, "place")} left` : "full"}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="block text-sm font-medium">
            Start date
            <input type="date" name="startDate" min={minDate} required className={`${inputClass} mt-1`} />
          </label>
        )}
        <label className="block text-sm font-medium">
          Travelers
          <select name="travelers" value={count} onChange={(e) => setTravelers(Number(e.target.value))} className={`${inputClass} mt-1`}>
            {Array.from({ length: maxTravelers }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {plural(n, "traveler")}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm font-medium">
          Message (optional)
          <textarea name="note" rows={3} maxLength={1000} placeholder="Room preferences, dietary needs, questions…" className={`${inputClass} mt-1`} />
        </label>
        <div className="flex justify-between border-t border-gray-100 pt-3 font-semibold">
          <span>Total</span>
          <span>{money(pricePerPerson * count)}</span>
        </div>
        {state?.error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {state.error}
          </p>
        )}
        <SubmitButton pendingText="Sending…" className="w-full">
          Request this tour
        </SubmitButton>
        <p className="text-center text-xs text-gray-500">
          No payment now. We&apos;ll confirm availability with you.
          {money(1) !== "$1" && " Prices are converted from USD at approximate rates."}
        </p>
      </form>
    </div>
  );
}
