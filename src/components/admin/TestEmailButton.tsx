"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/forms";
import { SubmitButton } from "../SubmitButton";

export function TestEmailButton({ action }: { action: () => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <SubmitButton variant="secondary" pendingText="Sending…">
        Send test email to me
      </SubmitButton>
      {(state?.ok || state?.error) && (
        <p className={`max-w-xs text-right text-xs ${state.error ? "text-red-600" : "text-green-700"}`}>{state.error ?? state.ok}</p>
      )}
    </form>
  );
}
