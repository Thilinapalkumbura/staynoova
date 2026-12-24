import type { Metadata } from "next";
import Link from "next/link";
import { deleteTour } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { PageHeader, StatusBadge, Table } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { money, parseJsonArray, plural } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Tours" };

export default async function AdminTours() {
  await requireAdmin();
  const tours = await prisma.itinerary.findMany({
    include: {
      country: { select: { name: true } },
      _count: { select: { days: true, bookings: { where: { status: "pending" } } } },
    },
    orderBy: [{ country: { name: "asc" } }, { title: "asc" }],
  });

  return (
    <>
      <PageHeader
        title="Tours"
        sub="Day-by-day itineraries customers can request."
        action={
          <Link href="/admin/tours/new" className="rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-black">
            + Create tour
          </Link>
        }
      />
      <Table head={["Tour", "Country", "Length", "Price / person", "Open requests", "Status", ""]} empty={tours.length === 0}>
        {tours.map((t) => (
          <tr key={t.id}>
            <td className="px-4 py-3">
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={parseJsonArray(t.images)[0]} alt="" className="h-12 w-16 shrink-0 rounded-lg bg-gray-100 object-cover" />
                <Link href={`/tours/${t.slug}`} className="max-w-[260px] truncate font-medium hover:underline">
                  {t.title}
                </Link>
              </div>
            </td>
            <td className="px-4 py-3">{t.country.name}</td>
            <td className="px-4 py-3">{plural(t._count.days, "day")}</td>
            <td className="px-4 py-3">{money(t.pricePerPerson)}</td>
            <td className="px-4 py-3">
              {t._count.bookings > 0 ? (
                <Link href="/admin/tour-requests?status=pending" className="font-semibold text-amber-700 underline">
                  {t._count.bookings} pending
                </Link>
              ) : (
                "—"
              )}
            </td>
            <td className="px-4 py-3">
              <StatusBadge status={t.published ? "published" : "draft"} />
            </td>
            <td className="px-4 py-3">
              <div className="flex justify-end gap-2">
                <Link href={`/admin/tours/${t.id}`} className="rounded-lg border border-gray-300 px-3 py-1.5 text-sm font-medium hover:bg-gray-50">
                  Edit
                </Link>
                <ActionButton
                  action={deleteTour.bind(null, t.id)}
                  label="Delete"
                  variant="danger"
                  confirmText={`Delete “${t.title}” and all its requests?`}
                />
              </div>
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
