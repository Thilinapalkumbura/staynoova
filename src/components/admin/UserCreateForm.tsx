"use client";

import { useActionState, useEffect, useRef } from "react";
import { adminCreateUser } from "@/actions/admin";
import { Field, inputClass } from "../Field";
import { SubmitButton } from "../SubmitButton";

export function UserCreateForm() {
  const [state, action] = useActionState(adminCreateUser, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  const e = state?.fieldErrors ?? {};
  const v = (state?.values ?? {}) as Record<string, string>;

  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <form ref={formRef} action={action} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" noValidate>
      <Field label="Name" name="name" errors={e.name}>
        <input id="name" name="name" defaultValue={v.name} autoComplete="off" className={inputClass} />
      </Field>
      <Field label="Email" name="email" errors={e.email}>
        <input id="email" name="email" type="email" defaultValue={v.email} autoComplete="off" className={inputClass} />
      </Field>
      <Field label="Role" name="role" errors={e.role}>
        <select id="role" name="role" defaultValue={v.role || "user"} className={inputClass}>
          <option value="user">User (guest / host)</option>
          <option value="staff">Staff (bookings, tour requests, reviews)</option>
          <option value="admin">Admin (full access)</option>
        </select>
      </Field>
      <Field label="Password (optional)" name="password" errors={e.password} hint="Leave empty to email an invitation instead.">
        <input id="password" name="password" type="password" autoComplete="new-password" className={inputClass} />
      </Field>
      <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
        <SubmitButton variant="dark" pendingText="Creating…">
          Create user
        </SubmitButton>
        {state?.ok && <p className="text-sm text-green-700">{state.ok}</p>}
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      </div>
    </form>
  );
}
