import type { Metadata } from "next";
import Link from "next/link";
import { adminDeleteReview } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { PageHeader, SearchBox, Table } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { fmtDate, plural } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Reviews" };

export default async function AdminReviews({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const term = ((await searchParams).q ?? "").trim();

  const reviews = await prisma.review.findMany({
    where: term
      ? {
          OR: [
            { comment: { contains: term, mode: "insensitive" } },
            { user: { name: { contains: term, mode: "insensitive" } } },
            { listing: { title: { contains: term, mode: "insensitive" } } },
          ],
        }
      : {},
    include: { user: { select: { name: true } }, listing: { select: { id: true, title: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <>
      <PageHeader title="Reviews" sub={`${plural(reviews.length, "review")} shown`} />
      <SearchBox placeholder="Search comment, reviewer or listing" defaultValue={term} />
      <Table head={["Rating", "Review", "Reviewer", "Listing", "Date", ""]} empty={reviews.length === 0}>
        {reviews.map((r) => (
          <tr key={r.id}>
            <td className="whitespace-nowrap px-4 py-3 text-rose-500">
              {"★".repeat(r.rating)}
              <span className="text-gray-300">{"★".repeat(5 - r.rating)}</span>
            </td>
            <td className="max-w-[320px] px-4 py-3">
              <p className="line-clamp-2">{r.comment}</p>
            </td>
            <td className="px-4 py-3">{r.user.name}</td>
            <td className="px-4 py-3">
              <Link href={`/hotels/${r.listing.id}#reviews`} className="block max-w-[200px] truncate hover:underline">
                {r.listing.title}
              </Link>
            </td>
            <td className="whitespace-nowrap px-4 py-3">{fmtDate(r.createdAt)}</td>
            <td className="px-4 py-3 text-right">
              <ActionButton
                action={adminDeleteReview.bind(null, r.id)}
                label="Delete"
                variant="danger"
                confirmText="Delete this review?"
              />
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
