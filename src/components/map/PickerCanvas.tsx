"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LMap, Marker } from "leaflet";
import { useEffect, useRef } from "react";

const round = (n: number) => Math.round(n * 1e6) / 1e6;

/** The interactive map part of the location picker (browser only). */
export default function PickerCanvas({
  lat,
  lng,
  onPick,
  focus = 0,
}: {
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
  /** Increment to zoom the map to the current coordinates (after an address search). */
  focus?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const initial = useRef({ lat, lng });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      const { lat: la, lng: ln } = initial.current;
      const map = L.map(el.current).setView(la !== null && ln !== null ? [la, ln] : [20, 10], la !== null ? 14 : 2);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
        maxZoom: 19,
      }).addTo(map);
      map.on("click", (e) => pickRef.current(round(e.latlng.lat), round(e.latlng.lng)));
      mapRef.current = map;
      sync(L, la, ln);
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  function sync(L: typeof import("leaflet"), la: number | null, ln: number | null) {
    const map = mapRef.current;
    if (!map) return;
    if (la === null || ln === null) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLatLng([la, ln]);
      return;
    }
    const pin = document.createElement("span");
    pin.className = "block h-5 w-5 rounded-full border-[3px] border-white bg-rose-600 shadow-lg";
    const marker = L.marker([la, ln], { draggable: true, icon: L.divIcon({ html: pin, className: "", iconAnchor: [10, 10] }) }).addTo(map);
    marker.on("dragend", () => {
      const p = marker.getLatLng();
      pickRef.current(round(p.lat), round(p.lng));
    });
    markerRef.current = marker;
  }

  // Move the pin when the coordinates change (typed or picked).
  useEffect(() => {
    (async () => sync((await import("leaflet")).default, lat, lng))();
  }, [lat, lng]);

  useEffect(() => {
    if (focus && lat !== null && lng !== null) mapRef.current?.setView([lat, lng], 16);
    // Only zoom when a search result is picked, not on every click or keystroke.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus]);

  return <div ref={el} className="z-0 h-72 w-full overflow-hidden rounded-xl bg-gray-100" />;
}
