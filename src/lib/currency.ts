// Display currencies. All prices are stored and booked in USD; other currencies are shown
// using approximate fixed rates (update CURRENCIES or load live rates for production).

export const CURRENCIES = {
  USD: { rate: 1, label: "US dollar", decimals: 0 },
  EUR: { rate: 0.92, label: "Euro", decimals: 0 },
  GBP: { rate: 0.79, label: "British pound", decimals: 0 },
  LKR: { rate: 300, label: "Sri Lankan rupee", decimals: 0 },
  INR: { rate: 83, label: "Indian rupee", decimals: 0 },
  JPY: { rate: 150, label: "Japanese yen", decimals: 0 },
  AUD: { rate: 1.52, label: "Australian dollar", decimals: 0 },
} as const;
export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_COOKIE = "currency";

export const isCurrency = (v: unknown): v is CurrencyCode => typeof v === "string" && v in CURRENCIES;

/** Formats a USD amount in the chosen display currency. */
export function formatMoney(usd: number, code: CurrencyCode = "USD") {
  const c = CURRENCIES[code];
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: code,
    maximumFractionDigits: c.decimals,
    minimumFractionDigits: 0,
  }).format(usd * c.rate);
}
