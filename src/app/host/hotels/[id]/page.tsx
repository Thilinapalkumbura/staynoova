import type { Metadata } from "next";
import { HotelManager } from "@/components/HotelManager";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Manage hotel" };

export default async function HostHotel({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const user = await requireUser(`/host/hotels/${id}`);
  const flash = sp.created ? "Hotel created. Now add its room types below." : sp.saved ? "Hotel details saved." : undefined;
  return (
    <div className="pt-8">
      <HotelManager area="host" hotelId={id} user={user} flash={flash} />
    </div>
  );
}
