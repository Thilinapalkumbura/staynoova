"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext } from "react";
import { CURRENCIES, CURRENCY_COOKIE, formatMoney, type CurrencyCode } from "@/lib/currency";

const Ctx = createContext<CurrencyCode>("USD");

export function CurrencyProvider({ code, children }: { code: CurrencyCode; children: React.ReactNode }) {
  return <Ctx.Provider value={code}>{children}</Ctx.Provider>;
}

/** Formatter for client components: `const price = usePrice(); price(120)`. */
export function usePrice() {
  const code = useContext(Ctx);
  return (usd: number) => formatMoney(usd, code);
}

export function CurrencySelect() {
  const code = useContext(Ctx);
  const router = useRouter();
  return (
    <label className="text-sm">
      <span className="sr-only">Currency</span>
      <select
        value={code}
        onChange={(e) => {
          document.cookie = `${CURRENCY_COOKIE}=${e.target.value}; path=/; max-age=31536000; samesite=lax`;
          router.refresh();
        }}
        className="rounded-full border border-gray-300 bg-white px-2 py-1.5 text-sm font-medium hover:border-gray-900"
        title="Display currency"
      >
        {Object.entries(CURRENCIES).map(([k, c]) => (
          <option key={k} value={k} title={c.label}>
            {k}
          </option>
        ))}
      </select>
    </label>
  );
}
