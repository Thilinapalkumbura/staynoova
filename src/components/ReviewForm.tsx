"use client";

import { useActionState, useState } from "react";
import type { ReviewState } from "@/actions/reviews";
import { inputClass } from "./Field";
import { SubmitButton } from "./SubmitButton";

export function ReviewForm({ action }: { action: (state: ReviewState, fd: FormData) => Promise<ReviewState> }) {
  const [state, formAction] = useActionState(action, undefined);
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);

  if (state?.ok) {
    return <p className="rounded-xl bg-green-50 p-4 text-green-800">Thanks! Your review has been posted.</p>;
  }

  return (
    <form id="review" action={formAction} className="space-y-3 rounded-2xl border border-gray-200 p-5">
      <p className="font-semibold">How was your stay?</p>
      <input type="hidden" name="rating" value={rating} />
      <div className="flex gap-1" role="radiogroup" aria-label="Rating" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={rating === n}
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            onClick={() => setRating(n)}
            onMouseEnter={() => setHover(n)}
            className={`text-3xl leading-none transition ${n <= (hover || rating) ? "text-rose-500" : "text-gray-300"}`}
          >
            ★
          </button>
        ))}
      </div>
      <textarea
        name="comment"
        rows={4}
        placeholder="Share what you liked and anything that could be better"
        className={inputClass}
        required
        minLength={10}
      />
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <SubmitButton pendingText="Posting…">Post review</SubmitButton>
    </form>
  );
}
