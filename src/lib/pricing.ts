import { addDays, toDay } from "./format";

export type Rate = { startDate: Date; endDate: Date; pricePerNight: number; label: string };

/**
 * Price of one room for each night of the stay. A seasonal rate applies to the nights it covers;
 * if rates overlap, the one that starts latest wins. Other nights use the base price.
 */
export function stayPrice(basePrice: number, rates: Rate[], checkIn: Date, nights: number) {
  const sorted = [...rates].sort((a, b) => b.startDate.getTime() - a.startDate.getTime());
  const nightly = Array.from({ length: nights }, (_, i) => {
    const night = addDays(checkIn, i);
    const rate = sorted.find((r) => r.startDate <= night && r.endDate > night);
    return { date: toDay(night), price: rate?.pricePerNight ?? basePrice, label: rate?.label ?? "" };
  });
  const total = nightly.reduce((s, n) => s + n.price, 0);
  const seasonal = nightly.some((n) => n.price !== basePrice);
  return { total, nightly, seasonal };
}
