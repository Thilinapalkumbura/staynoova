"use client";

import dynamic from "next/dynamic";

// Leaflet needs `window`, so the map itself only renders in the browser.
export const MapView = dynamic(() => import("./LeafletMap"), {
  ssr: false,
  loading: () => <div className="h-80 w-full animate-pulse rounded-2xl bg-gray-100" />,
});
export { default as MapPicker } from "./MapPicker";
export type { MapMarker } from "./LeafletMap";
