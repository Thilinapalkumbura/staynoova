import type { Metadata } from "next";
import Link from "next/link";
import { deleteTourRequest, setTourRequestStatus } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { PageHeader, StatusBadge, Table } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { bookingRef, fmtDate, money, plural } from "@/lib/format";
import { requireTeam } from "@/lib/session";

export const metadata: Metadata = { title: "Tour requests" };

const FILTERS = { all: "All", pending: "Pending", confirmed: "Confirmed", rejected: "Declined", cancelled: "Cancelled" } as const;

export default async function AdminTourRequests({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const me = await requireTeam();
  const { status } = await searchParams;
  const filter = status && status in FILTERS && status !== "all" ? status : null;

  const requests = await prisma.tourBooking.findMany({
    where: filter ? { status: filter } : {},
    include: {
      user: { select: { name: true, email: true } },
      itinerary: { select: { slug: true, title: true, country: { select: { name: true } } } },
    },
    orderBy: [{ createdAt: "desc" }],
  });

  return (
    <>
      <PageHeader title="Tour requests" sub={`${plural(requests.length, "request")} shown`} />
      <div className="mb-4 flex flex-wrap gap-2">
        {Object.entries(FILTERS).map(([key, label]) => (
          <Link
            key={key}
            href={key === "all" ? "/admin/tour-requests" : `/admin/tour-requests?status=${key}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${
              (filter ?? "all") === key ? "bg-gray-900 text-white" : "border border-gray-300 hover:bg-gray-50"
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      <Table head={["Ref", "Customer", "Tour", "Start", "Travelers", "Total", "Status", ""]} empty={requests.length === 0}>
        {requests.map((r) => (
          <tr key={r.id} className={r.status === "pending" ? "bg-amber-50/40" : undefined}>
            <td className="px-4 py-3 font-mono text-xs">{bookingRef(r.id)}</td>
            <td className="px-4 py-3">
              <p className="font-medium">{r.user.name}</p>
              <p className="text-xs text-gray-500">{r.user.email}</p>
            </td>
            <td className="px-4 py-3">
              <Link href={`/tours/${r.itinerary.slug}`} className="block max-w-[220px] truncate font-medium hover:underline">
                {r.itinerary.title}
              </Link>
              <p className="text-xs text-gray-500">{r.itinerary.country.name}</p>
              {r.note && <p className="mt-1 max-w-[260px] text-xs italic text-gray-600">“{r.note}”</p>}
            </td>
            <td className="whitespace-nowrap px-4 py-3">{fmtDate(r.startDate)}</td>
            <td className="px-4 py-3">{r.travelers}</td>
            <td className="px-4 py-3">{money(r.totalPrice)}</td>
            <td className="px-4 py-3">
              <StatusBadge status={r.status} />
            </td>
            <td className="px-4 py-3">
              <div className="flex flex-wrap justify-end gap-2">
                {r.status === "pending" && (
                  <>
                    <ActionButton action={setTourRequestStatus.bind(null, r.id, "confirmed")} label="Confirm" variant="success" />
                    <ActionButton action={setTourRequestStatus.bind(null, r.id, "rejected")} label="Decline" variant="danger" confirmText="Decline this tour request?" />
                  </>
                )}
                {r.status === "confirmed" && (
                  <ActionButton action={setTourRequestStatus.bind(null, r.id, "cancelled")} label="Cancel" confirmText="Cancel this confirmed tour?" />
                )}
                {(r.status === "rejected" || r.status === "cancelled") && (
                  <ActionButton action={setTourRequestStatus.bind(null, r.id, "pending")} label="Reopen" />
                )}
                {me.role === "admin" && (
                  <ActionButton action={deleteTourRequest.bind(null, r.id)} label="Delete" variant="danger" confirmText="Delete this request permanently?" />
                )}
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
