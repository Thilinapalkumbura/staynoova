import { describe, expect, it } from "vitest";
import { addDays, todayUTC, toDay } from "@/lib/format";
import { buildQuery, parseDates, parseSearch, tripQuery } from "@/lib/search";

const ymd = (n: number) => toDay(addDays(todayUTC(), n));

describe("parseDates", () => {
  it("accepts a valid future stay", () => {
    const r = parseDates({ checkIn: ymd(5), checkOut: ymd(8) });
    expect(r.checkIn && toDay(r.checkIn)).toBe(ymd(5));
    expect(r.checkOut && toDay(r.checkOut)).toBe(ymd(8));
  });
  it("ignores past, reversed, too-long or partial ranges", () => {
    for (const p of [
      { checkIn: ymd(-2), checkOut: ymd(1) },
      { checkIn: ymd(5), checkOut: ymd(5) },
      { checkIn: ymd(5), checkOut: ymd(3) },
      { checkIn: ymd(1), checkOut: ymd(80) },
      { checkIn: ymd(1) },
    ]) {
      expect(parseDates(p)).toEqual({ checkIn: null, checkOut: null });
    }
  });
});

describe("parseSearch", () => {
  it("reads and validates every filter", () => {
    const s = parseSearch({
      q: "  Kandy ",
      country: "sri-lanka",
      category: "Resort",
      stars: "4",
      guests: "3",
      minPrice: "50",
      maxPrice: "200",
      amenities: ["Spa", "Not an amenity", "Free Wifi"],
      sort: "price_asc",
    });
    expect(s).toMatchObject({
      q: "Kandy",
      country: "sri-lanka",
      category: "Resort",
      stars: 4,
      guests: 3,
      minPrice: 50,
      maxPrice: 200,
      amenities: ["Spa", "Free Wifi"],
      sort: "price_asc",
    });
  });
  it("drops invalid values", () => {
    const s = parseSearch({ category: "Castle", stars: "9", guests: "-1", sort: "random", minPrice: "abc" });
    expect(s).toMatchObject({ category: "", stars: null, guests: null, sort: "recommended", minPrice: null });
  });
});

describe("query helpers", () => {
  it("buildQuery applies changes and removes empty values", () => {
    expect(buildQuery({ q: "Rome", category: "Resort", amenities: ["Spa", "Bar"] }, { category: "", sort: "rating" })).toBe(
      "q=Rome&amenities=Spa&amenities=Bar&sort=rating",
    );
  });
  it("tripQuery carries only dates and guests", () => {
    const checkIn = addDays(todayUTC(), 3);
    const checkOut = addDays(todayUTC(), 5);
    expect(tripQuery({ checkIn, checkOut, guests: 2 })).toBe(`checkIn=${toDay(checkIn)}&checkOut=${toDay(checkOut)}&guests=2`);
    expect(tripQuery({ checkIn: null, checkOut: null, guests: null })).toBe("");
  });
});
