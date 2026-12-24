import { describe, expect, it } from "vitest";
import { addDays, bookingRef, nightsBetween, parseDay, parseJsonArray, plural, slugify, stars, toDay } from "@/lib/format";

describe("parseDay", () => {
  it("parses YYYY-MM-DD as UTC midnight", () => {
    expect(parseDay("2027-03-01")?.toISOString()).toBe("2027-03-01T00:00:00.000Z");
  });
  it("rejects bad formats and impossible dates", () => {
    for (const bad of ["", "2027-3-1", "01/03/2027", "2027-02-30", "2027-13-01", null, 42, undefined]) {
      expect(parseDay(bad)).toBeNull();
    }
  });
});

describe("date helpers", () => {
  it("counts nights between dates", () => {
    expect(nightsBetween(parseDay("2027-01-01")!, parseDay("2027-01-04")!)).toBe(3);
    expect(nightsBetween(parseDay("2027-01-04")!, parseDay("2027-01-01")!)).toBe(-3);
  });
  it("adds days and formats back to YYYY-MM-DD", () => {
    expect(toDay(addDays(parseDay("2027-12-30")!, 3))).toBe("2028-01-02");
  });
});

describe("text helpers", () => {
  it("pluralises", () => {
    expect(plural(1, "night")).toBe("1 night");
    expect(plural(2, "night")).toBe("2 nights");
    expect(plural(0, "room")).toBe("0 rooms");
  });
  it("renders 0–5 stars, clamped", () => {
    expect(stars(3)).toBe("★★★");
    expect(stars(9)).toBe("★★★★★");
    expect(stars(-1)).toBe("");
  });
  it("makes URL slugs", () => {
    expect(slugify("Classic Sri Lanka in 7 Days!")).toBe("classic-sri-lanka-in-7-days");
    expect(slugify("  Café Crème  ")).toBe("cafe-creme");
    expect(slugify("a".repeat(200))).toHaveLength(80);
  });
  it("uses the last 8 characters as the booking reference", () => {
    expect(bookingRef("cmxabc12345678")).toBe("12345678");
  });
  it("parses JSON string arrays defensively", () => {
    expect(parseJsonArray('["a","b"]')).toEqual(["a", "b"]);
    expect(parseJsonArray('["a",1,null]')).toEqual(["a"]);
    expect(parseJsonArray("{}")).toEqual([]);
    expect(parseJsonArray("not json")).toEqual([]);
  });
});
