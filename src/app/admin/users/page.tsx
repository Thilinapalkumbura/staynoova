import type { Metadata } from "next";
import { adminDeleteUser, adminSendPasswordLink, adminSetRole } from "@/actions/admin";
import { ActionButton } from "@/components/ActionButton";
import { PageHeader, SearchBox, StatusBadge, Table } from "@/components/admin/ui";
import { UserCreateForm } from "@/components/admin/UserCreateForm";
import { prisma } from "@/lib/db";
import { fmtDate, plural } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Users" };

export default async function AdminUsers({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const me = await requireAdmin();
  const term = ((await searchParams).q ?? "").trim();

  const users = await prisma.user.findMany({
    where: term ? { OR: [{ name: { contains: term, mode: "insensitive" } }, { email: { contains: term, mode: "insensitive" } }] } : {},
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
      emailVerified: true,
      passwordHash: true,
      accounts: { select: { provider: true } },
      _count: { select: { listings: true, bookings: true, reviews: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <>
      <PageHeader title="Users" sub={`${plural(users.length, "user")} shown`} />
      <details className="mb-6 rounded-2xl border border-gray-200 p-5" open={users.length === 0 ? true : undefined}>
        <summary className="cursor-pointer list-none font-semibold">+ Add a user or admin</summary>
        <div className="mt-4">
          <UserCreateForm />
        </div>
      </details>
      <SearchBox placeholder="Search name or email" defaultValue={term} />
      <Table head={["User", "Role", "Joined", "Hotels", "Bookings", "Reviews", ""]} empty={users.length === 0}>
        {users.map((u) => (
          <tr key={u.id}>
            <td className="px-4 py-3">
              <p className="font-medium">
                {u.name} {u.id === me.id && <span className="text-xs text-gray-500">(you)</span>}
              </p>
              <p className="text-xs text-gray-500">
                {u.email}
                {!u.emailVerified && <span className="ml-1 text-amber-700">(unconfirmed)</span>}
              </p>
              <p className="text-[11px] text-gray-400">
                Sign-in: {[...(u.passwordHash ? ["password"] : []), ...u.accounts.map((a) => a.provider)].join(", ") || "none"}
              </p>
            </td>
            <td className="px-4 py-3">
              <StatusBadge status={u.role} />
            </td>
            <td className="whitespace-nowrap px-4 py-3">{fmtDate(u.createdAt)}</td>
            <td className="px-4 py-3">{u._count.listings}</td>
            <td className="px-4 py-3">{u._count.bookings}</td>
            <td className="px-4 py-3">{u._count.reviews}</td>
            <td className="px-4 py-3">
              {u.id !== me.id && (
                <div className="flex flex-wrap justify-end gap-2">
                  <ActionButton
                    action={adminSendPasswordLink.bind(null, u.id)}
                    label="Send password link"
                    confirmText={`Email ${u.email} a link to set a new password?`}
                  />
                  {u.role !== "staff" && (
                    <ActionButton
                      action={adminSetRole.bind(null, u.id, "staff")}
                      label="Make staff"
                      confirmText={`Make ${u.name} Staynoova staff? They can handle all bookings, tour requests and reviews, but not users, hotels or reports.`}
                    />
                  )}
                  {u.role !== "admin" && (
                    <ActionButton
                      action={adminSetRole.bind(null, u.id, "admin")}
                      label="Make admin"
                      confirmText={`Give ${u.name} full admin access?`}
                    />
                  )}
                  {u.role !== "user" && (
                    <ActionButton
                      action={adminSetRole.bind(null, u.id, "user")}
                      label={u.role === "admin" ? "Remove admin" : "Remove staff"}
                      confirmText={`Make ${u.name} a regular user again?`}
                    />
                  )}
                  <ActionButton
                    action={adminDeleteUser.bind(null, u.id)}
                    label="Delete"
                    variant="danger"
                    confirmText={`Delete ${u.name}? Their ${u._count.listings} hotel(s), ${u._count.bookings} booking(s) and ${u._count.reviews} review(s) will also be deleted.`}
                  />
                </div>
              )}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}
