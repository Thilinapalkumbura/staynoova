"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { getCurrentUser } from "@/lib/session";

/** Saves or un-saves a listing. Returns the new state, or null when signed out. */
export async function toggleFavorite(listingId: string): Promise<{ saved: boolean } | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const key = { userId_listingId: { userId: user.id, listingId } };
  const existing = await prisma.favorite.findUnique({ where: key });
  if (existing) {
    await prisma.favorite.delete({ where: key });
  } else {
    const listing = await prisma.listing.findUnique({ where: { id: listingId }, select: { id: true } });
    if (!listing) return { saved: false };
    await prisma.favorite.create({ data: { userId: user.id, listingId } });
  }
  revalidatePath("/saved");
  return { saved: !existing };
}
