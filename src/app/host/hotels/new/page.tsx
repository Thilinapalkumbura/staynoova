import type { Metadata } from "next";
import { HotelManager } from "@/components/HotelManager";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Add a hotel" };

export default async function HostNewHotel() {
  const user = await requireUser("/host/hotels/new");
  return (
    <div className="pt-8">
      <HotelManager area="host" hotelId={null} user={user} />
    </div>
  );
}
