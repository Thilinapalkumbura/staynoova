"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState, FormValues } from "@/lib/forms";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";
import { ImagesField } from "./ImagesField";

export function CountryForm({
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
      <Field label="Country name" name="name" errors={e.name}>
        <input name="name" defaultValue={str("name")} className={inputClass} placeholder="Sri Lanka" />
      </Field>
      <Field label="Description" name="description" errors={e.description}>
        <textarea name="description" rows={3} defaultValue={str("description")} className={inputClass} />
      </Field>
      <ImagesField defaultUrls={str("images")} errors={e.images} single label="Cover image" />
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
