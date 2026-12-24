"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { canReview } from "@/lib/listings";
import { requireUser } from "@/lib/session";

export type ReviewState = { error?: string; ok?: boolean } | undefined;

const ReviewSchema = z.object({
  rating: z.coerce.number().int().min(1, "Choose a rating").max(5),
  comment: z.string().trim().min(10, "Write at least 10 characters").max(1000),
});

export async function createReview(listingId: string, _: ReviewState, fd: FormData): Promise<ReviewState> {
  const user = await requireUser(`/hotels/${listingId}`);
  if (!(await canReview(user.id, listingId))) {
    return { error: "You can review a place once, after your stay." };
  }
  const parsed = ReviewSchema.safeParse({ rating: fd.get("rating") ?? 0, comment: fd.get("comment") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check your review" };

  await prisma.review.create({ data: { listingId, userId: user.id, ...parsed.data } });
  revalidatePath(`/hotels/${listingId}`);
  revalidatePath("/trips");
  return { ok: true };
}
