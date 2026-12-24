import type { Metadata } from "next";
import Link from "next/link";
import { requireTeam } from "@/lib/session";
import { NOINDEX } from "@/lib/seo";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · Staynoova" }, robots: NOINDEX };

// staff: true = company staff see it too (each of those pages also checks with requireTeam).
const NAV = [
  { href: "/admin", label: "Overview", icon: "▦", staff: true },
  { href: "/admin/countries", label: "Countries", icon: "◎" },
  { href: "/admin/hotels", label: "Hotels & rooms", icon: "⌂" },
  { href: "/admin/tours", label: "Tours", icon: "✈" },
  { href: "/admin/bookings", label: "Hotel bookings", icon: "▤", staff: true },
  { href: "/admin/tour-requests", label: "Tour requests", icon: "✉", staff: true },
  { href: "/admin/reports", label: "Reports", icon: "▥" },
  { href: "/admin/users", label: "Users", icon: "☺" },
  { href: "/admin/reviews", label: "Reviews", icon: "★", staff: true },
  { href: "/admin/emails", label: "Emails", icon: "✎" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await requireTeam();
  const isAdmin = user.role === "admin";
  return (
    <div className="grid gap-8 pt-6 lg:grid-cols-[220px_1fr]">
      <aside>
        <p className="mb-3 px-3 text-xs font-bold uppercase tracking-wider text-gray-500">{isAdmin ? "Admin panel" : "Staff panel"}</p>
        <nav className="flex gap-1 overflow-x-auto lg:flex-col">
          {NAV.filter((n) => isAdmin || n.staff).map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-100 hover:text-gray-900"
            >
              <span aria-hidden className="w-4 text-center text-gray-400">
                {n.icon}
              </span>
              {n.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
