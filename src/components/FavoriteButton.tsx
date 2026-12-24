"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toggleFavorite } from "@/actions/favorites";

export function FavoriteButton({
  listingId,
  initialSaved,
  variant = "overlay",
}: {
  listingId: string;
  initialSaved: boolean;
  variant?: "overlay" | "inline";
}) {
  const [saved, setSaved] = useState(initialSaved);
  const [, startTransition] = useTransition();
  const router = useRouter();

  function onClick() {
    const previous = saved;
    setSaved(!previous);
    startTransition(async () => {
      try {
        const result = await toggleFavorite(listingId);
        if (!result) {
          setSaved(previous);
          router.push(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          return;
        }
        setSaved(result.saved);
      } catch {
        setSaved(previous);
      }
    });
  }

  const heart = (
    <svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden>
      <path
        d="M12 21s-7.5-4.6-9.6-9.3C.9 8.3 3 4.5 6.7 4.5c2.1 0 3.6 1.1 5.3 3 1.7-1.9 3.2-3 5.3-3 3.7 0 5.8 3.8 4.3 7.2C19.5 16.4 12 21 12 21z"
        fill={saved ? "#e11d48" : variant === "overlay" ? "rgba(0,0,0,0.45)" : "none"}
        stroke={variant === "overlay" ? "white" : "currentColor"}
        strokeWidth="1.8"
      />
    </svg>
  );

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={saved}
      aria-label={saved ? "Remove from saved" : "Save"}
      className={
        variant === "overlay"
          ? "rounded-full p-1 transition hover:scale-110"
          : "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium underline hover:bg-gray-100"
      }
    >
      {heart}
      {variant === "inline" && (saved ? "Saved" : "Save")}
    </button>
  );
}
