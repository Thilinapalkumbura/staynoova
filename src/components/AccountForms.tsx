"use client";

import Link from "next/link";
import { useActionState } from "react";
import { requestPasswordReset, resendVerification, resetPassword } from "@/actions/auth";
import { Field, inputClass } from "./Field";
import { SubmitButton } from "./SubmitButton";

export function ForgotPasswordForm() {
  const [state, action] = useActionState(requestPasswordReset, undefined);
  if (state?.ok) return <p className="rounded-lg bg-green-50 px-4 py-3 text-green-900">{state.ok}</p>;
  return (
    <form action={action} className="space-y-4" noValidate>
      <Field label="Email" name="email" errors={state?.fieldErrors?.email}>
        <input id="email" name="email" type="email" autoComplete="email" className={inputClass} />
      </Field>
      {state?.error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
      <SubmitButton className="w-full" pendingText="Sending…">
        Send reset link
      </SubmitButton>
    </form>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPassword, undefined);
  const e = state?.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="token" value={token} />
      <Field label="New password" name="password" errors={e.password} hint="At least 8 characters">
        <input id="password" name="password" type="password" autoComplete="new-password" className={inputClass} />
      </Field>
      <Field label="Confirm new password" name="confirm" errors={e.confirm}>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" className={inputClass} />
      </Field>
      {state?.error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}{" "}
          <Link href="/forgot-password" className="underline">
            Request a new link
          </Link>
        </p>
      )}
      <SubmitButton className="w-full" pendingText="Saving…">
        Set new password
      </SubmitButton>
    </form>
  );
}

/** Banner for signed-in users who haven't confirmed their email yet. */
export function VerifyEmailBanner({ email }: { email: string }) {
  const [state, action] = useActionState(resendVerification, undefined);
  return (
    <div className="border-b border-amber-200 bg-amber-50">
      <form action={action} className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm text-amber-900 sm:px-6">
        <span>
          Please confirm your email (<strong>{email}</strong>) to send booking requests.
        </span>
        {state?.ok || state?.error ? (
          <span className="font-medium">{state.ok ?? state.error}</span>
        ) : (
          <button type="submit" className="font-semibold underline">
            Resend confirmation email
          </button>
        )}
      </form>
    </div>
  );
}
