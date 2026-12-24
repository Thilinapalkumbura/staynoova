"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

const MESSAGES: Record<string, Record<string, { text: string; ok: boolean }>> = {
  verified: {
    "1": { text: "✓ Thanks! Your email is confirmed.", ok: true },
    invalid: { text: "That confirmation link is invalid or has expired. Use “Resend confirmation email” to get a new one.", ok: false },
  },
  reset: { "1": { text: "✓ Your password has been changed and you're logged in.", ok: true } },
};

/** One-off messages passed in the URL (?verified=1, ?reset=1); removes the param after showing. */
export function Flash() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    for (const key of Object.keys(MESSAGES)) {
      const m = MESSAGES[key][params.get(key) ?? ""];
      if (m) {
        setMsg(m);
        const rest = new URLSearchParams(params);
        rest.delete(key);
        router.replace(rest.size ? `${pathname}?${rest}` : pathname, { scroll: false });
        return;
      }
    }
  }, [params, pathname, router]);

  if (!msg) return null;
  return (
    <div className={`border-b ${msg.ok ? "border-green-200 bg-green-50 text-green-900" : "border-red-200 bg-red-50 text-red-800"}`}>
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-2 text-sm sm:px-6">
        <span>{msg.text}</span>
        <button type="button" onClick={() => setMsg(null)} aria-label="Dismiss" className="text-lg leading-none">
          ×
        </button>
      </div>
    </div>
  );
}
