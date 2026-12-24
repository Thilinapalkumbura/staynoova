import type { Metadata } from "next";
import { HotelManager } from "@/components/HotelManager";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Edit hotel" };

export default async function AdminHotel({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const user = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const flash = sp.created ? "Hotel created. Now add its room types below." : sp.saved ? "Hotel details saved." : undefined;
  return <HotelManager area="admin" hotelId={id} user={user} flash={flash} />;
}
