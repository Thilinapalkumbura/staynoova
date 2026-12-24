import { afterEach, describe, expect, it, vi } from "vitest";
import { distanceKm, geocode } from "@/lib/geo";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { requestHeaders } from "../helpers/next";
import { checkImages, filesFrom } from "@/lib/uploads";

describe("distanceKm", () => {
  it("is zero for the same point and symmetric", () => {
    const colombo = { lat: 6.9271, lng: 79.8612 };
    const kandy = { lat: 7.2906, lng: 80.6337 };
    expect(distanceKm(colombo, colombo)).toBe(0);
    expect(distanceKm(colombo, kandy)).toBeCloseTo(distanceKm(kandy, colombo), 6);
  });
  it("matches known distances (Colombo → Kandy ≈ 94 km)", () => {
    expect(distanceKm({ lat: 6.9271, lng: 79.8612 }, { lat: 7.2906, lng: 80.6337 })).toBeGreaterThan(90);
    expect(distanceKm({ lat: 6.9271, lng: 79.8612 }, { lat: 7.2906, lng: 80.6337 })).toBeLessThan(98);
  });
});

describe("geocode", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("ignores very short queries without calling the service", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    expect(await geocode("ab")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns places, sends a User-Agent and caches results", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify([{ display_name: "Galle Fort, Sri Lanka", lat: "6.03", lon: "80.21" }]), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const first = await geocode("Galle Fort unit-test");
    const second = await geocode("galle fort UNIT-TEST");
    expect(first).toEqual([{ name: "Galle Fort, Sri Lanka", lat: 6.03, lng: 80.21 }]);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("q=Galle+Fort+unit-test");
    expect(init.headers["User-Agent"]).toMatch(/Staynoova/);
  });

  it("returns an empty list when the service fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await geocode("Some place that fails")).toEqual([]);
  });
});

describe("rateLimit", () => {
  it("allows up to the limit inside the window, then blocks", () => {
    const key = `unit-${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimit(key, 3, 60_000))).toEqual([true, true, true]);
    expect(rateLimit(key, 3, 60_000)).toBe(false);
  });
  it("allows again once the window has passed", () => {
    vi.useFakeTimers();
    const key = `unit-${Math.random()}`;
    rateLimit(key, 1, 1000);
    expect(rateLimit(key, 1, 1000)).toBe(false);
    vi.advanceTimersByTime(1001);
    expect(rateLimit(key, 1, 1000)).toBe(true);
    vi.useRealTimers();
  });
  it("counts keys separately", () => {
    expect(rateLimit("a-" + Math.random(), 1, 1000)).toBe(true);
    expect(rateLimit("b-" + Math.random(), 1, 1000)).toBe(true);
  });
});

describe("clientIp", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    requestHeaders.clear();
    requestHeaders.set("x-forwarded-for", "203.0.113.1");
  });

  it("uses the address our proxy appended, not one the visitor sent", async () => {
    // The visitor sent "X-Forwarded-For: 1.2.3.4"; Railway's proxy appended the real address.
    requestHeaders.set("x-forwarded-for", "1.2.3.4, 198.51.100.7");
    expect(await clientIp()).toBe("198.51.100.7");
  });

  it("so faking the header doesn't give a fresh rate limit", async () => {
    const ips = [];
    for (const fake of ["1.1.1.1", "2.2.2.2", "3.3.3.3"]) {
      requestHeaders.set("x-forwarded-for", `${fake}, 198.51.100.7`);
      ips.push(await clientIp());
    }
    expect(new Set(ips)).toEqual(new Set(["198.51.100.7"]));
  });

  it("can trust a named header instead (Cloudflare proxy)", async () => {
    vi.stubEnv("TRUSTED_IP_HEADER", "CF-Connecting-IP");
    requestHeaders.set("x-forwarded-for", "1.2.3.4, 172.64.0.1");
    requestHeaders.set("cf-connecting-ip", "198.51.100.9");
    expect(await clientIp()).toBe("198.51.100.9");
    requestHeaders.delete("cf-connecting-ip");
    expect(await clientIp()).toBe("unknown"); // never falls back to a header the visitor controls
  });

  it("falls back to X-Real-IP, then a fixed key", async () => {
    requestHeaders.clear();
    requestHeaders.set("x-real-ip", "198.51.100.8");
    expect(await clientIp()).toBe("198.51.100.8");
    requestHeaders.clear();
    expect(await clientIp()).toBe("local");
  });
});

describe("upload checks", () => {
  it("picks only non-empty files", () => {
    const fd = new FormData();
    fd.append("imageFiles", new File([], "empty.png", { type: "image/png" }));
    fd.append("imageFiles", new File(["x"], "a.png", { type: "image/png" }));
    fd.append("imageFiles", "not a file");
    expect(filesFrom(fd, "imageFiles").map((f) => f.name)).toEqual(["a.png"]);
  });
  // Real file signatures ("magic bytes") for each allowed type.
  const SIGNATURES: Record<string, Uint8Array<ArrayBuffer>> = {
    "image/jpeg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]),
    "image/png": new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]),
    "image/gif": new TextEncoder().encode("GIF89a\x01\x00"),
    "image/webp": new TextEncoder().encode("RIFF\x10\x00\x00\x00WEBPVP8 "),
  };

  it("accepts real JPG/PNG/WebP/GIF images", async () => {
    for (const [type, bytes] of Object.entries(SIGNATURES)) {
      expect(await checkImages([new File([bytes], "photo", { type })]), type).toBeNull();
    }
  });

  it("rejects other types, even when renamed", async () => {
    expect(await checkImages([new File(["<svg/>"], "a.svg", { type: "image/svg+xml" })])).toMatch(/not a JPG/);
  });

  it("rejects files whose content doesn't match the type they claim", async () => {
    // e.g. an HTML page or a script uploaded with an image type and name
    for (const type of Object.keys(SIGNATURES)) {
      const fake = new File(["<html><script>alert(1)</script></html>"], "photo.png", { type });
      expect(await checkImages([fake]), type).toMatch(/is not a valid/);
    }
    // a PNG claiming to be a JPEG
    expect(await checkImages([new File([SIGNATURES["image/png"]], "a.jpg", { type: "image/jpeg" })])).toMatch(/not a valid JPG/);
    expect(await checkImages([new File([], "empty.gif", { type: "image/gif" })])).toMatch(/not a valid GIF/);
  });
});
