import type { Metadata } from "next";
import { HotelManager } from "@/components/HotelManager";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Add hotel" };

export default async function AdminNewHotel() {
  const user = await requireAdmin();
  return <HotelManager area="admin" hotelId={null} user={user} />;
}
