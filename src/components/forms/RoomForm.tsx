"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState, FormValues } from "@/lib/forms";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";
import { ImagesField } from "./ImagesField";

export function RoomForm({
  action,
  initial,
  submitLabel,
  resetOnSuccess = false,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  initial: FormValues;
  submitLabel: string;
  resetOnSuccess?: boolean;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const v = state?.values ?? initial;
  const e = state?.fieldErrors ?? {};
  const str = (k: string) => (typeof v[k] === "string" ? (v[k] as string) : "");

  useEffect(() => {
    if (state?.ok && resetOnSuccess) formRef.current?.reset();
  }, [state, resetOnSuccess]);

  return (
    <form ref={formRef} action={formAction} className="space-y-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Room name" name="name" errors={e.name}>
          <input name="name" defaultValue={str("name")} className={inputClass} placeholder="Deluxe Double" />
        </Field>
        <Field label="Beds" name="beds" errors={e.beds}>
          <input name="beds" defaultValue={str("beds")} className={inputClass} placeholder="1 king bed" />
        </Field>
      </div>
      <Field label="Description" name="description" errors={e.description}>
        <textarea name="description" rows={2} defaultValue={str("description")} className={inputClass} />
      </Field>
      <div className="grid grid-cols-3 gap-4">
        <Field label="Price / night ($)" name="pricePerNight" errors={e.pricePerNight}>
          <input name="pricePerNight" type="number" min={1} defaultValue={str("pricePerNight")} className={inputClass} />
        </Field>
        <Field label="Guests per room" name="capacity" errors={e.capacity}>
          <input name="capacity" type="number" min={1} defaultValue={str("capacity") || "2"} className={inputClass} />
        </Field>
        <Field label="Number of rooms" name="quantity" errors={e.quantity}>
          <input name="quantity" type="number" min={1} defaultValue={str("quantity") || "1"} className={inputClass} />
        </Field>
      </div>
      <ImagesField defaultUrls={str("images")} errors={e.images} label="Room photos (optional)" />
      <div className="flex items-center gap-4">
        <SubmitButton pendingText="Saving…" variant="dark">
          {submitLabel}
        </SubmitButton>
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
      </div>
    </form>
  );
}
