"use client";

import { useActionState } from "react";
import type { FormState } from "@/lib/forms";
import { SubmitButton } from "./SubmitButton";

/** A one-click action (cancel, confirm, delete…) with an optional confirm prompt and inline error. */
export function ActionButton({
  action,
  label,
  confirmText,
  variant = "secondary",
  pendingText = "…",
}: {
  action: () => Promise<FormState>;
  label: string;
  confirmText?: string;
  variant?: "secondary" | "danger" | "success" | "dark" | "primary";
  pendingText?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className="inline-block"
      onSubmit={(e) => {
        if (confirmText && !confirm(confirmText)) e.preventDefault();
      }}
    >
      <SubmitButton variant={variant} pendingText={pendingText} className="whitespace-nowrap">
        {label}
      </SubmitButton>
      {state?.error && <p className="mt-1 max-w-56 text-left text-xs text-red-600">{state.error}</p>}
    </form>
  );
}
