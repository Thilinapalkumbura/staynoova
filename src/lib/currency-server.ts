import { cookies } from "next/headers";
import { cache } from "react";
import { CURRENCY_COOKIE, formatMoney, isCurrency, type CurrencyCode } from "./currency";

/** The visitor's display currency (from a cookie), cached per request. */
export const getCurrency = cache(async (): Promise<CurrencyCode> => {
  const v = (await cookies()).get(CURRENCY_COOKIE)?.value;
  return isCurrency(v) ? v : "USD";
});

/** Returns a formatter for the visitor's currency: `const price = await priceFormatter(); price(120)`. */
export async function priceFormatter() {
  const code = await getCurrency();
  return (usd: number) => formatMoney(usd, code);
}
