import { prisma } from "@/lib/db";
import { commissionOf } from "@/lib/commission";
import { toDay } from "@/lib/format";
import { getCurrentUser } from "@/lib/session";

// Spreadsheet-safe CSV cell: quote, double quotes, and neutralise formula injection (=, +, -, @).
const cell = (v: string | number) => {
  let s = String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

/** All hotel bookings as CSV (admins only). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return new Response("Not found", { status: 404 });

  const bookings = await prisma.booking.findMany({
    include: {
      user: { select: { name: true, email: true } },
      room: { select: { name: true } },
      listing: { select: { title: true, city: true, country: { select: { name: true } }, host: { select: { email: true } } } },
    },
    orderBy: { checkIn: "desc" },
  });
  const header = ["Reference", "Status", "Created", "Check-in", "Check-out", "Hotel", "City", "Country", "Host email", "Room", "Rooms", "Guests", "Guest", "Guest email", "Total USD", "Commission USD"];
  const rows = bookings.map((b) =>
    [
      b.id.slice(-8).toUpperCase(), b.status, toDay(b.createdAt), toDay(b.checkIn), toDay(b.checkOut),
      b.listing.title, b.listing.city, b.listing.country.name, b.listing.host.email, b.room.name, b.rooms, b.guests,
      b.user.name, b.user.email, b.totalPrice, b.status === "confirmed" ? commissionOf(b.totalPrice) : 0,
    ].map(cell).join(","),
  );
  return new Response([header.map(cell).join(","), ...rows].join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="staynoova-bookings-${toDay(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
