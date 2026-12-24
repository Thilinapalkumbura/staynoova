"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/forms";
import { inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";

type Action = (state: FormState, fd: FormData) => Promise<FormState>;

function useResetOnOk(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) ref.current?.reset();
  }, [state]);
  return ref;
}

export function RateForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useResetOnOk(state);
  return (
    <form ref={ref} action={formAction} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_1fr_1.3fr_auto] sm:items-end">
      <label className="text-xs font-medium">
        From
        <input type="date" name="startDate" required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Until (checkout)
        <input type="date" name="endDate" required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Price / night ($)
        <input type="number" name="pricePerNight" min={1} required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Label (optional)
        <input name="label" placeholder="High season" className={`${inputClass} mt-1 text-sm`} />
      </label>
      <SubmitButton variant="dark" pendingText="…" className="col-span-2 text-sm sm:col-span-1">
        Add price
      </SubmitButton>
      {(state?.error || state?.ok) && (
        <p className={`col-span-full text-sm ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}

export function BlockForm({ action, max }: { action: Action; max: number }) {
  const [state, formAction] = useActionState(action, undefined);
  const ref = useResetOnOk(state);
  return (
    <form ref={ref} action={formAction} className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_0.7fr_1.3fr_auto] sm:items-end">
      <label className="text-xs font-medium">
        From
        <input type="date" name="startDate" required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Until (reopen)
        <input type="date" name="endDate" required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Rooms
        <input type="number" name="rooms" min={1} max={max} defaultValue={1} required className={`${inputClass} mt-1 text-sm`} />
      </label>
      <label className="text-xs font-medium">
        Reason (optional)
        <input name="note" placeholder="Renovation" className={`${inputClass} mt-1 text-sm`} />
      </label>
      <SubmitButton variant="dark" pendingText="…" className="col-span-2 text-sm sm:col-span-1">
        Block
      </SubmitButton>
      {(state?.error || state?.ok) && (
        <p className={`col-span-full text-sm ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}
