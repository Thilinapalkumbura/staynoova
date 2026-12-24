import type { Metadata } from "next";
import { PageHeader, Stat } from "@/components/admin/ui";
import { RevenueChart } from "@/components/admin/RevenueChart";
import { COMMISSION_PERCENT, commissionOf, netOf } from "@/lib/commission";
import { prisma } from "@/lib/db";
import { addDays, money, nightsBetween, todayUTC } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Reports" };

const monthKey = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const monthLabel = (d: Date) => d.toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });

/** Room-nights of [a, b) that fall inside [from, to). */
const overlapNights = (a: Date, b: Date, from: Date, to: Date) =>
  Math.max(0, nightsBetween(a > from ? a : from, b < to ? b : to));

export default async function AdminReports() {
  await requireAdmin();
  const today = todayUTC();
  const start = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 11, 1));
  const end = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 3, 1));
  const window = { from: today, to: addDays(today, 30) };

  const [confirmed, hotels, tourRevenue, requests] = await Promise.all([
    prisma.booking.findMany({
      where: { status: "confirmed" },
      include: { listing: { select: { hostId: true, country: { select: { name: true } } } } },
    }),
    prisma.listing.findMany({
      include: {
        host: { select: { id: true, name: true, email: true } },
        country: { select: { name: true } },
        rooms: { include: { blocks: { where: { startDate: { lt: window.to }, endDate: { gt: window.from } } } } },
        bookings: {
          where: { status: { in: ["confirmed", "pending"] }, checkIn: { lt: window.to }, checkOut: { gt: window.from } },
          select: { checkIn: true, checkOut: true, rooms: true, status: true },
        },
      },
      orderBy: { title: "asc" },
    }),
    prisma.tourBooking.aggregate({ where: { status: "confirmed" }, _sum: { totalPrice: true }, _count: true }),
    prisma.booking.groupBy({ by: ["status"], _count: true }),
  ]);

  // Monthly revenue by check-in month.
  const months: { key: string; label: string; value: number; bookings: number }[] = [];
  for (let d = start; d < end; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
    months.push({ key: monthKey(d), label: monthLabel(d), value: 0, bookings: 0 });
  }
  for (const b of confirmed) {
    const m = months.find((x) => x.key === monthKey(b.checkIn));
    if (m) {
      m.value += b.totalPrice;
      m.bookings++;
    }
  }

  const completed = confirmed.filter((b) => b.checkOut <= today);
  const gross = completed.reduce((s, b) => s + b.totalPrice, 0);
  const upcomingGross = confirmed.filter((b) => b.checkOut > today).reduce((s, b) => s + b.totalPrice, 0);
  const totalRequests = requests.reduce((s, r) => s + r._count, 0);
  const answered = requests.filter((r) => ["confirmed", "rejected"].includes(r.status)).reduce((s, r) => s + r._count, 0);
  const acceptRate = answered ? Math.round(((requests.find((r) => r.status === "confirmed")?._count ?? 0) / answered) * 100) : 0;

  // Occupancy for the next 30 days.
  const occupancy = hotels.map((h) => {
    const capacity = h.rooms.reduce((s, r) => s + r.quantity * 30, 0);
    const blocked = h.rooms.reduce((s, r) => s + r.blocks.reduce((t, b) => t + b.rooms * overlapNights(b.startDate, b.endDate, window.from, window.to), 0), 0);
    const booked = h.bookings.filter((b) => b.status === "confirmed").reduce((s, b) => s + b.rooms * overlapNights(b.checkIn, b.checkOut, window.from, window.to), 0);
    const sellable = Math.max(0, capacity - blocked);
    return { id: h.id, title: h.title, country: h.country.name, pct: sellable ? Math.round((booked / sellable) * 100) : 0, booked, sellable };
  }).sort((a, b) => b.pct - a.pct);
  const totalSellable = occupancy.reduce((s, o) => s + o.sellable, 0);
  const totalBooked = occupancy.reduce((s, o) => s + o.booked, 0);

  // Revenue by country and host earnings (completed stays).
  const byCountry = new Map<string, number>();
  for (const b of completed) byCountry.set(b.listing.country.name, (byCountry.get(b.listing.country.name) ?? 0) + b.totalPrice);
  const hostMap = new Map<string, { name: string; email: string; gross: number; stays: number }>();
  const hostInfo = new Map(hotels.map((h) => [h.host.id, h.host]));
  for (const b of completed) {
    const host = hostInfo.get(b.listing.hostId);
    if (!host) continue;
    const row = hostMap.get(host.id) ?? { name: host.name, email: host.email, gross: 0, stays: 0 };
    row.gross += b.totalPrice;
    row.stays++;
    hostMap.set(host.id, row);
  }
  const hosts = [...hostMap.values()].sort((a, b) => b.gross - a.gross);

  return (
    <>
      <PageHeader
        title="Reports"
        sub={`Commission rate: ${COMMISSION_PERCENT}% of completed stays (set COMMISSION_PERCENT in .env).`}
        action={
          <a href="/admin/reports/bookings.csv" className="rounded-lg border border-gray-300 px-4 py-2.5 text-sm font-semibold hover:bg-gray-50">
            ⬇ Export bookings (CSV)
          </a>
        }
      />

      <dl className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Stat label="Completed stays revenue" value={money(gross)} />
        <Stat label={`Staynoova commission (${COMMISSION_PERCENT}%)`} value={money(commissionOf(gross))} />
        <Stat label="Upcoming confirmed revenue" value={money(upcomingGross)} />
        <Stat label="Confirmed tours" value={`${money(tourRevenue._sum.totalPrice ?? 0)} · ${tourRevenue._count}`} />
        <Stat label="Occupancy, next 30 days" value={`${totalSellable ? Math.round((totalBooked / totalSellable) * 100) : 0}%`} />
        <Stat label="Booking requests (all time)" value={String(totalRequests)} />
        <Stat label="Request acceptance rate" value={`${acceptRate}%`} />
        <Stat label="Completed stays" value={String(completed.length)} />
      </dl>

      <div className="mt-8">
        <RevenueChart data={months.map(({ label, value, bookings }) => ({ label, value, bookings }))} />
      </div>

      <div className="mt-8 grid gap-8 xl:grid-cols-2">
        <section>
          <h2 className="mb-3 text-lg font-semibold">Occupancy, next 30 days</h2>
          <div className="overflow-hidden rounded-2xl border border-gray-200">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                <tr>
                  <th className="px-4 py-2 font-semibold">Hotel</th>
                  <th className="px-4 py-2 font-semibold">Room-nights</th>
                  <th className="w-40 px-4 py-2 font-semibold">Occupancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {occupancy.map((o) => (
                  <tr key={o.id}>
                    <td className="px-4 py-2">
                      <p className="max-w-[220px] truncate font-medium">{o.title}</p>
                      <p className="text-xs text-gray-500">{o.country}</p>
                    </td>
                    <td className="px-4 py-2 text-gray-600">
                      {o.booked} / {o.sellable}
                    </td>
                    <td className="px-4 py-2">
                      <div className="flex items-center gap-2">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-gray-100" aria-hidden>
                          <div className="h-full rounded-full bg-[#257de0]" style={{ width: `${Math.min(100, o.pct)}%` }} />
                        </div>
                        <span className="w-10 text-right tabular-nums text-gray-900">{o.pct}%</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-8">
          <section>
            <h2 className="mb-3 text-lg font-semibold">Host earnings (completed stays)</h2>
            <div className="overflow-hidden rounded-2xl border border-gray-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                  <tr>
                    <th className="px-4 py-2 font-semibold">Host</th>
                    <th className="px-4 py-2 text-right font-semibold">Gross</th>
                    <th className="px-4 py-2 text-right font-semibold">Commission</th>
                    <th className="px-4 py-2 text-right font-semibold">Host payout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {hosts.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-gray-500">No completed stays yet.</td>
                    </tr>
                  )}
                  {hosts.map((h) => (
                    <tr key={h.email}>
                      <td className="px-4 py-2">
                        <p className="font-medium">{h.name}</p>
                        <p className="text-xs text-gray-500">{h.stays} stays · {h.email}</p>
                      </td>
                      <td className="px-4 py-2 text-right tabular-nums">{money(h.gross)}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{money(commissionOf(h.gross))}</td>
                      <td className="px-4 py-2 text-right font-semibold tabular-nums">{money(netOf(h.gross))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-lg font-semibold">Revenue by country (completed stays)</h2>
            <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200 text-sm">
              {[...byCountry.entries()]
                .sort((a, b) => b[1] - a[1])
                .map(([country, value]) => (
                  <li key={country} className="flex justify-between px-4 py-2">
                    <span>{country}</span>
                    <span className="tabular-nums">{money(value)}</span>
                  </li>
                ))}
              {byCountry.size === 0 && <li className="px-4 py-6 text-center text-gray-500">No completed stays yet.</li>}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
