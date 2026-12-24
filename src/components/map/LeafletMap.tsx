"use client";

import "leaflet/dist/leaflet.css";
import type { Map as LMap } from "leaflet";
import { useEffect, useRef } from "react";

export type MapMarker = {
  id: string;
  lat: number;
  lng: number;
  /** Short text shown on the pin itself, e.g. a price or day number. */
  label: string;
  title: string;
  subtitle?: string;
  href?: string;
};

const TILE_URL = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

/**
 * OpenStreetMap map (Leaflet) with labelled pins. `route` connects the pins in order.
 * Popups are built with DOM nodes + textContent, so names can't inject HTML.
 */
export default function LeafletMap({
  markers,
  route = false,
  className = "h-80",
  zoom = 13,
}: {
  markers: MapMarker[];
  route?: boolean;
  className?: string;
  /** Zoom used when there is a single marker. */
  zoom?: number;
}) {
  const el = useRef<HTMLDivElement>(null);
  const key = JSON.stringify(markers.map((m) => [m.id, m.lat, m.lng, m.label]));

  useEffect(() => {
    let map: LMap | null = null;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false });
      L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 19 }).addTo(map);

      for (const m of markers) {
        const pin = document.createElement("span");
        pin.className = route
          ? "flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-rose-600 text-xs font-bold text-white shadow"
          : "inline-block whitespace-nowrap rounded-full border border-gray-300 bg-white px-2 py-0.5 text-xs font-semibold text-gray-900 shadow";
        pin.textContent = m.label;
        const icon = L.divIcon({ html: pin, className: "", iconSize: undefined, iconAnchor: route ? [14, 14] : [20, 12] });

        const popup = document.createElement("div");
        const title = document.createElement(m.href ? "a" : "strong");
        title.textContent = m.title;
        title.className = "font-semibold text-gray-900";
        if (m.href) (title as HTMLAnchorElement).href = m.href;
        popup.appendChild(title);
        if (m.subtitle) {
          const sub = document.createElement("div");
          sub.className = "text-gray-600";
          sub.textContent = m.subtitle;
          popup.appendChild(sub);
        }
        L.marker([m.lat, m.lng], { icon, title: m.title }).bindPopup(popup).addTo(map);
      }

      if (route && markers.length > 1) {
        L.polyline(
          markers.map((m) => [m.lat, m.lng] as [number, number]),
          { color: "#e11d48", weight: 3, opacity: 0.7, dashArray: "6 6" },
        ).addTo(map);
      }

      if (markers.length === 1) map.setView([markers[0].lat, markers[0].lng], zoom);
      else if (markers.length > 1) map.fitBounds(L.latLngBounds(markers.map((m) => [m.lat, m.lng])), { padding: [40, 40], maxZoom: 14 });
      else map.setView([20, 0], 2);
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
    // Re-create the map only when the markers actually change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, route, zoom]);

  return <div ref={el} className={`z-0 w-full overflow-hidden rounded-2xl bg-gray-100 ${className}`} role="region" aria-label="Map" />;
}
