"use client";

import { useActionState, useEffect, useRef } from "react";
import type { FormState } from "@/lib/forms";
import { inputClass } from "./Field";
import { SubmitButton } from "./SubmitButton";

type Msg = { id: string; body: string; mine: boolean; author: string; at: string };

export function MessageThread({
  messages,
  action,
  placeholder,
}: {
  messages: Msg[];
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  placeholder: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state?.ok) formRef.current?.reset();
  }, [state]);

  return (
    <div>
      {messages.length === 0 ? (
        <p className="mb-4 text-sm text-gray-500">No messages yet.</p>
      ) : (
        <ol className="mb-4 space-y-3">
          {messages.map((m) => (
            <li key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
              <div className={`max-w-[85%] rounded-2xl px-4 py-2 ${m.mine ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-900"}`}>
                <p className="whitespace-pre-line text-sm">{m.body}</p>
                <p className={`mt-1 text-[11px] ${m.mine ? "text-white/70" : "text-gray-500"}`}>
                  {m.author} · {m.at}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <form ref={formRef} action={formAction} className="space-y-2">
        <textarea name="body" rows={3} maxLength={2000} required placeholder={placeholder} className={inputClass} />
        <div className="flex items-center gap-3">
          <SubmitButton variant="dark" pendingText="Sending…">
            Send message
          </SubmitButton>
          {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        </div>
      </form>
    </div>
  );
}
