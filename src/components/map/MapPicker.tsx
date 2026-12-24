"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { inputClass } from "../Field";

// Only the map canvas is browser-only; the inputs always render, so saving a hotel
// never drops its coordinates even if the map hasn't loaded.
const PickerCanvas = dynamic(() => import("./PickerCanvas"), {
  ssr: false,
  loading: () => <div className="h-72 w-full animate-pulse rounded-xl bg-gray-100" />,
});

const toNum = (v: string) => {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) ? n : null;
};

/** Click the map (or drag the pin) to set the hotel's location. Submits "latitude" / "longitude". */
export default function MapPicker({ latitude, longitude, errors }: { latitude: string; longitude: string; errors?: string[] }) {
  const [lat, setLat] = useState(latitude);
  const [lng, setLng] = useState(longitude);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<{ name: string; lat: number; lng: number }[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [focus, setFocus] = useState(0);

  async function search() {
    if (query.trim().length < 3) return;
    setSearching(true);
    setSearchError("");
    try {
      const res = await fetch(`/api/geocode?q=${encodeURIComponent(query)}`);
      const data = (await res.json()) as { places?: { name: string; lat: number; lng: number }[]; error?: string };
      if (!res.ok) setSearchError(data.error ?? "Search failed");
      setResults(data.places ?? []);
    } catch {
      setSearchError("Search failed. Check your connection.");
    } finally {
      setSearching(false);
    }
  }
  const la = toNum(lat);
  const ln = toNum(lng);
  const valid = la !== null && ln !== null && Math.abs(la) <= 90 && Math.abs(ln) <= 180;

  return (
    <div className="space-y-3">
      <div>
        <p className="text-sm font-medium">Location on map</p>
        <p className="text-xs text-gray-500">Search for the address, then click the exact spot or drag the pin. You can also type the coordinates.</p>
      </div>
      <div className="relative">
        <div className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault(); // don't submit the hotel form
                search();
              }
            }}
            placeholder="Search address, e.g. 12 Lake Road, Kandy"
            className={inputClass}
          />
          <button
            type="button"
            onClick={search}
            disabled={searching}
            className="shrink-0 rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white hover:bg-black disabled:opacity-60"
          >
            {searching ? "…" : "Find"}
          </button>
        </div>
        {searchError && <p className="mt-1 text-sm text-red-600">{searchError}</p>}
        {results && (
          <ul className="absolute z-[1000] mt-1 max-h-64 w-full overflow-auto rounded-xl border border-gray-200 bg-white text-sm shadow-lg">
            {results.length === 0 && <li className="px-3 py-2 text-gray-500">No places found.</li>}
            {results.map((r) => (
              <li key={`${r.lat},${r.lng}`}>
                <button
                  type="button"
                  className="w-full px-3 py-2 text-left hover:bg-gray-50"
                  onClick={() => {
                    setLat(String(Math.round(r.lat * 1e6) / 1e6));
                    setLng(String(Math.round(r.lng * 1e6) / 1e6));
                    setResults(null);
                    setFocus((f) => f + 1);
                  }}
                >
                  {r.name}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <PickerCanvas
        focus={focus}
        lat={valid ? la : null}
        lng={valid ? ln : null}
        onPick={(a, b) => {
          setLat(String(a));
          setLng(String(b));
        }}
      />
      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-3">
        <label className="text-sm">
          Latitude
          <input name="latitude" value={lat} onChange={(e) => setLat(e.target.value)} inputMode="decimal" className={`${inputClass} mt-1`} placeholder="e.g. 6.9271" />
        </label>
        <label className="text-sm">
          Longitude
          <input name="longitude" value={lng} onChange={(e) => setLng(e.target.value)} inputMode="decimal" className={`${inputClass} mt-1`} placeholder="e.g. 79.8612" />
        </label>
        <button
          type="button"
          onClick={() => {
            setLat("");
            setLng("");
          }}
          className="rounded-lg border border-gray-300 px-3 py-2.5 text-sm hover:bg-gray-50"
        >
          Clear
        </button>
      </div>
      {errors?.map((e) => (
        <p key={e} className="text-sm text-red-600">
          {e}
        </p>
      ))}
    </div>
  );
}
