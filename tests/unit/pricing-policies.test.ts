import { describe, expect, it } from "vitest";
import { COMMISSION_PERCENT, commissionOf, netOf } from "@/lib/commission";
import { CURRENCIES, formatMoney, isCurrency } from "@/lib/currency";
import { parseDay } from "@/lib/format";
import { cancelDeadline, guestCanCancel, isPolicy, policyOf } from "@/lib/policies";
import { stayPrice } from "@/lib/pricing";

const d = (s: string) => parseDay(s)!;

describe("stayPrice (seasonal pricing)", () => {
  it("uses the base price when there are no rates", () => {
    expect(stayPrice(100, [], d("2027-05-01"), 3)).toMatchObject({ total: 300, seasonal: false });
  });

  it("applies a rate only to the nights it covers (end date exclusive)", () => {
    const rates = [{ startDate: d("2027-05-02"), endDate: d("2027-05-04"), pricePerNight: 150, label: "Festival" }];
    const p = stayPrice(100, rates, d("2027-05-01"), 4); // 1st,2nd,3rd,4th
    expect(p.nightly.map((n) => n.price)).toEqual([100, 150, 150, 100]);
    expect(p.total).toBe(500);
    expect(p.seasonal).toBe(true);
    expect(p.nightly[1].label).toBe("Festival");
  });

  it("lets the most recently starting rate win when rates overlap", () => {
    const rates = [
      { startDate: d("2027-12-01"), endDate: d("2028-01-01"), pricePerNight: 200, label: "December" },
      { startDate: d("2027-12-24"), endDate: d("2027-12-27"), pricePerNight: 400, label: "Christmas" },
    ];
    const p = stayPrice(100, rates, d("2027-12-23"), 3);
    expect(p.nightly.map((n) => n.price)).toEqual([200, 400, 400]);
  });
});

describe("cancellation policies", () => {
  const today = d("2027-06-01");

  it("knows the policies and falls back to flexible", () => {
    expect(isPolicy("strict")).toBe(true);
    expect(isPolicy("whatever")).toBe(false);
    expect(policyOf("whatever").label).toBe("Flexible");
  });

  it("computes the deadline from check-in", () => {
    expect(cancelDeadline("flexible", d("2027-06-10")).toISOString().slice(0, 10)).toBe("2027-06-09");
    expect(cancelDeadline("moderate", d("2027-06-10")).toISOString().slice(0, 10)).toBe("2027-06-05");
    expect(cancelDeadline("strict", d("2027-06-20")).toISOString().slice(0, 10)).toBe("2027-06-06");
  });

  it("lets guests withdraw pending requests until check-in", () => {
    expect(guestCanCancel("strict", { status: "pending", checkIn: d("2027-06-02") }, today)).toBe(true);
    expect(guestCanCancel("strict", { status: "pending", checkIn: d("2027-05-30") }, today)).toBe(false);
  });

  it("lets guests cancel confirmed bookings only until the deadline", () => {
    expect(guestCanCancel("flexible", { status: "confirmed", checkIn: d("2027-06-02") }, today)).toBe(true); // deadline = today
    expect(guestCanCancel("moderate", { status: "confirmed", checkIn: d("2027-06-05") }, today)).toBe(false);
    expect(guestCanCancel("strict", { status: "confirmed", checkIn: d("2027-06-15") }, today)).toBe(true);
    expect(guestCanCancel("strict", { status: "confirmed", checkIn: d("2027-06-14") }, today)).toBe(false);
  });

  it("never allows cancelling closed bookings", () => {
    for (const status of ["cancelled", "rejected", "expired"]) {
      expect(guestCanCancel("flexible", { status, checkIn: d("2027-07-01") }, today)).toBe(false);
    }
  });
});

describe("currency", () => {
  it("formats USD and converts to other currencies", () => {
    expect(formatMoney(120)).toBe("$120");
    expect(formatMoney(100, "EUR")).toBe(`€${100 * CURRENCIES.EUR.rate}`);
    expect(formatMoney(10, "LKR")).toContain("3,000");
  });
  it("validates currency codes", () => {
    expect(isCurrency("GBP")).toBe(true);
    expect(isCurrency("XYZ")).toBe(false);
  });
});

describe("commission", () => {
  it("takes the configured percentage and pays the rest to the host", () => {
    expect(COMMISSION_PERCENT).toBe(15);
    expect(commissionOf(1000)).toBe(150);
    expect(netOf(1000)).toBe(850);
    expect(commissionOf(333)).toBe(50); // rounded
  });
});
