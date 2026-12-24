import Link from "next/link";
import { cancelBooking, respondToBooking } from "@/actions/bookings";
import { bookingRef, fmtShortDate, money } from "@/lib/format";
import { ActionButton } from "./ActionButton";
import { displayStatus, StatusBadge } from "./StatusBadge";

export type BookingRow = {
  id: string;
  status: string;
  expiresAt?: Date | null;
  checkIn: Date;
  checkOut: Date;
  rooms: number;
  guests: number;
  totalPrice: number;
  user: { name: string; email: string };
  room: { name: string };
  listing: { id: string; title: string };
};

/** Hotel bookings table with confirm / decline / cancel actions (for hosts and admins). */
export function BookingTable({
  rows,
  today,
  actions = true,
  extraActions,
}: {
  rows: BookingRow[];
  today: Date;
  actions?: boolean;
  extraActions?: (b: BookingRow) => React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto rounded-2xl border border-gray-200">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead className="bg-gray-50 text-xs uppercase text-gray-500">
          <tr>
            <th className="px-4 py-3 font-semibold">Ref</th>
            <th className="px-4 py-3 font-semibold">Guest</th>
            <th className="px-4 py-3 font-semibold">Hotel & room</th>
            <th className="px-4 py-3 font-semibold">Dates</th>
            <th className="px-4 py-3 font-semibold">Total</th>
            <th className="px-4 py-3 font-semibold">Status</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {rows.length === 0 && (
            <tr>
              <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                Nothing here.
              </td>
            </tr>
          )}
          {rows.map((b) => {
            const open = ["pending", "confirmed"].includes(b.status) && b.checkIn >= today;
            return (
              <tr key={b.id} className={b.status === "pending" ? "bg-amber-50/40" : undefined}>
                <td className="px-4 py-3 font-mono text-xs">
                  <Link href={`/trips/${b.id}`} className="hover:underline">
                    {bookingRef(b.id)}
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <p className="font-medium">{b.user.name}</p>
                  <p className="text-xs text-gray-500">{b.user.email}</p>
                </td>
                <td className="px-4 py-3">
                  <Link href={`/hotels/${b.listing.id}`} className="block max-w-[220px] truncate font-medium hover:underline">
                    {b.listing.title}
                  </Link>
                  <p className="text-xs text-gray-500">
                    {b.rooms} × {b.room.name} · {b.guests} guests
                  </p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {fmtShortDate(b.checkIn)} – {fmtShortDate(b.checkOut)}
                </td>
                <td className="px-4 py-3">{money(b.totalPrice)}</td>
                <td className="px-4 py-3">
                  <StatusBadge status={displayStatus(b.status, b.checkOut, today)} />
                  {b.status === "pending" && b.expiresAt && (
                    <p className="mt-1 text-xs text-amber-700">
                      Answer within {Math.max(1, Math.round((b.expiresAt.getTime() - Date.now()) / 3_600_000))}h
                    </p>
                  )}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap justify-end gap-2">
                    {actions && b.status === "pending" && b.checkIn >= today && (
                      <>
                        <ActionButton action={respondToBooking.bind(null, b.id, "confirmed")} label="Confirm" variant="success" />
                        <ActionButton action={respondToBooking.bind(null, b.id, "rejected")} label="Decline" variant="danger" confirmText="Decline this request?" />
                      </>
                    )}
                    {actions && b.status === "confirmed" && open && (
                      <ActionButton action={cancelBooking.bind(null, b.id)} label="Cancel" confirmText="Cancel this confirmed booking?" />
                    )}
                    {extraActions?.(b)}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
