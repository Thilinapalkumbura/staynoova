import { describe, expect, it } from "vitest";
import { parseBlockForm, parseCountryForm, parseHotelForm, parseRateForm, parseRoomForm, parseTourForm } from "@/lib/forms";
import { form } from "../helpers/db";

const hotelFields = {
  title: "Grand Lake Hotel",
  description: "A heritage hotel overlooking the lake with big rooms.",
  city: "Kandy",
  category: "Heritage",
  stars: "4",
  address: "1 Lake Road",
  checkInTime: "14:00",
  checkOutTime: "11:00",
  cancellationPolicy: "moderate",
  images: "https://example.com/1.jpg\nhttps://example.com/2.jpg",
  amenities: ["Spa", "Free Wifi", "Hacked amenity"],
};

describe("parseHotelForm", () => {
  it("accepts a valid hotel and normalises images/amenities", async () => {
    const r = await parseHotelForm(form(hotelFields));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(JSON.parse(r.data.images)).toEqual(["https://example.com/1.jpg", "https://example.com/2.jpg"]);
    expect(JSON.parse(r.data.amenities)).toEqual(["Spa", "Free Wifi"]);
    expect(r.data).toMatchObject({ stars: 4, cancellationPolicy: "moderate", latitude: null, longitude: null });
  });

  it("reports field errors and returns the typed values", async () => {
    const r = await parseHotelForm(form({ ...hotelFields, title: "x", stars: "7", category: "Castle", checkInTime: "2pm", cancellationPolicy: "lenient" }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(Object.keys(r.state!.fieldErrors!)).toEqual(expect.arrayContaining(["title", "stars", "category", "checkInTime", "cancellationPolicy"]));
    expect(r.state!.values!.title).toBe("x");
  });

  it("needs at least one photo and rejects non-http URLs", async () => {
    const none = await parseHotelForm(form({ ...hotelFields, images: "" }));
    expect(!none.ok && none.state!.fieldErrors!.images).toEqual(["Add at least one photo (upload or URL)"]);
    const js = await parseHotelForm(form({ ...hotelFields, images: "javascript:alert(1)" }));
    expect(!js.ok && js.state!.fieldErrors!.images?.[0]).toMatch(/http/);
  });

  it("rejects non-image and oversized uploads", async () => {
    const html = new File(["<script>"], "evil.html", { type: "text/html" });
    const r1 = await parseHotelForm(form({ ...hotelFields, imageFiles: [html] }));
    expect(!r1.ok && r1.state!.fieldErrors!.images?.[0]).toMatch(/not a JPG/);
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
    const r2 = await parseHotelForm(form({ ...hotelFields, imageFiles: [big] }));
    expect(!r2.ok && r2.state!.fieldErrors!.images?.[0]).toMatch(/larger than 5 MB/);
    // An HTML page that claims to be a PNG is caught by its content, not its name or type.
    const disguised = new File(["<html><script>alert(1)</script></html>"], "photo.png", { type: "image/png" });
    const r3 = await parseHotelForm(form({ ...hotelFields, imageFiles: [disguised] }));
    expect(!r3.ok && r3.state!.fieldErrors!.images?.[0]).toMatch(/not a valid PNG/);
  });

  it("accepts map coordinates only as a valid pair", async () => {
    const ok = await parseHotelForm(form({ ...hotelFields, latitude: "7.29", longitude: "80.63" }));
    expect(ok.ok && [ok.data.latitude, ok.data.longitude]).toEqual([7.29, 80.63]);
    for (const [lat, lng] of [["95", "10"], ["7", ""], ["abc", "1"]]) {
      const bad = await parseHotelForm(form({ ...hotelFields, latitude: lat, longitude: lng }));
      expect(!bad.ok && bad.state!.fieldErrors!.location).toBeTruthy();
    }
  });

  it("blocks saving when the caller adds an error (e.g. missing host)", async () => {
    const r = await parseHotelForm(form(hotelFields), { hostId: ["Choose a host"] });
    expect(!r.ok && r.state!.fieldErrors!.hostId).toEqual(["Choose a host"]);
  });
});

describe("parseRoomForm", () => {
  it("validates numbers and allows no photos", async () => {
    const ok = await parseRoomForm(form({ name: "Deluxe", description: "", beds: "1 king", pricePerNight: "120", capacity: "2", quantity: "5", images: "" }));
    expect(ok.ok && ok.data).toMatchObject({ pricePerNight: 120, capacity: 2, quantity: 5, images: "[]" });
    const bad = await parseRoomForm(form({ name: "", description: "", beds: "", pricePerNight: "0", capacity: "0", quantity: "1.5", images: "" }));
    expect(!bad.ok && Object.keys(bad.state!.fieldErrors!)).toEqual(expect.arrayContaining(["name", "pricePerNight", "capacity", "quantity"]));
  });
});

describe("parseCountryForm", () => {
  it("allows a single optional image", async () => {
    const ok = await parseCountryForm(form({ name: "Sri Lanka", description: "Island", images: "https://example.com/c.jpg" }));
    expect(ok.ok && ok.data.image).toBe("https://example.com/c.jpg");
    const none = await parseCountryForm(form({ name: "Peru", description: "", images: "" }));
    expect(none.ok && none.data.image).toBe("");
  });
});

describe("parseTourForm", () => {
  const tour = {
    title: "Hill Country Escape",
    summary: "Three days in the tea hills.",
    description: "Slow travel through the hill country with train rides.",
    pricePerPerson: "420",
    maxGroupSize: "10",
    images: "https://example.com/t.jpg",
    highlights: "Train ride\nTea factory",
    included: "Hotels",
    published: "on",
    departures: "2030-03-01\n2030-02-01\n2030-03-01",
    dayTitle: ["Arrive", "Hike"],
    dayDescription: ["Check in", "Little Adam's Peak"],
    dayCity: ["Ella", "Ella"],
    dayHotel: ["hotel-1", ""],
  };

  it("builds numbered days, sorted unique departures and lists", async () => {
    const r = await parseTourForm(form(tour));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.days).toEqual([
      { day: 1, title: "Arrive", description: "Check in", city: "Ella", listingId: "hotel-1" },
      { day: 2, title: "Hike", description: "Little Adam's Peak", city: "Ella", listingId: null },
    ]);
    expect(JSON.parse(r.data.departures)).toEqual(["2030-02-01", "2030-03-01"]);
    expect(JSON.parse(r.data.highlights)).toEqual(["Train ride", "Tea factory"]);
    expect(r.data).toMatchObject({ published: true, maxGroupSize: 10, pricePerPerson: 420 });
  });

  it("requires a title for every day and at least one day", async () => {
    const r = await parseTourForm(form({ ...tour, dayTitle: ["", "Hike"] }));
    expect(!r.ok && r.state!.fieldErrors!.days).toEqual(["Day 1: Every day needs a title"]);
    const none = await parseTourForm(form({ ...tour, dayTitle: [], dayDescription: [], dayCity: [], dayHotel: [] }));
    expect(!none.ok && none.state!.fieldErrors!.days).toContain("Add at least one day");
  });

  it("rejects badly formatted departure dates", async () => {
    const r = await parseTourForm(form({ ...tour, departures: "next friday" }));
    expect(!r.ok && r.state!.fieldErrors!.departures).toBeTruthy();
  });

  it("is unpublished when the box is unticked", async () => {
    const r = await parseTourForm(form({ ...tour, published: undefined }));
    expect(r.ok && r.data.published).toBe(false);
  });
});

describe("seasonal rate & blocked-date forms", () => {
  it("validates date ranges", () => {
    expect(parseRateForm(form({ startDate: "2030-01-01", endDate: "2030-01-05", pricePerNight: "150", label: "Peak" }))).toMatchObject({
      ok: true,
      data: { pricePerNight: 150, label: "Peak" },
    });
    expect(parseRateForm(form({ startDate: "2030-01-05", endDate: "2030-01-01", pricePerNight: "150" }))).toMatchObject({
      ok: false,
      error: "The end date must be after the start date",
    });
    expect(parseRateForm(form({ startDate: "", endDate: "", pricePerNight: "150" }))).toMatchObject({ ok: false });
    expect(parseRateForm(form({ startDate: "2030-01-01", endDate: "2030-01-05", pricePerNight: "0" }))).toMatchObject({ ok: false });
  });
  it("validates blocked rooms", () => {
    expect(parseBlockForm(form({ startDate: "2030-01-01", endDate: "2030-01-03", rooms: "2", note: "Paint" }))).toMatchObject({
      ok: true,
      data: { rooms: 2, note: "Paint" },
    });
    expect(parseBlockForm(form({ startDate: "2030-01-01", endDate: "2030-01-03", rooms: "0" }))).toMatchObject({ ok: false });
  });
});
