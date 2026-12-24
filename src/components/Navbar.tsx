import Link from "next/link";
import { logout } from "@/actions/auth";
import { CurrencySelect } from "./Currency";
import { getCurrentUser } from "@/lib/session";

const MAIN = [
  { href: "/hotels", label: "Hotels" },
  { href: "/destinations", label: "Destinations" },
  { href: "/tours", label: "Tours" },
];

export async function Navbar() {
  const user = await getCurrentUser();

  return (
    <header className="sticky top-0 z-30 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2 text-xl font-bold tracking-tight text-rose-600">
            <span aria-hidden>⌂</span> staynoova
          </Link>
          <nav className="hidden items-center gap-1 text-sm font-medium md:flex">
            {MAIN.map((m) => (
              <Link key={m.href} href={m.href} className="rounded-full px-3 py-2 text-gray-700 hover:bg-gray-100 hover:text-gray-900">
                {m.label}
              </Link>
            ))}
          </nav>
        </div>

        <nav className="flex items-center gap-1 text-sm">
          <CurrencySelect />
          {user ? (
            <>
              {(user.role === "admin" || user.role === "staff") && (
                <Link href="/admin" className="rounded-full bg-purple-100 px-3 py-2 font-medium text-purple-800 hover:bg-purple-200">
                  {user.role === "admin" ? "Admin" : "Staff"}
                </Link>
              )}
              <Link href="/trips" className="hidden rounded-full px-3 py-2 font-medium hover:bg-gray-100 sm:block">
                My trips
              </Link>
              <details className="relative">
                <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-gray-300 py-1.5 pl-3 pr-1.5 hover:shadow-md">
                  <span aria-hidden>☰</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-800 text-xs font-semibold text-white">
                    {user.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="sr-only">Account menu</span>
                </summary>
                <div className="absolute right-0 mt-2 w-56 overflow-hidden rounded-xl border border-gray-200 bg-white py-2 shadow-lg">
                  <p className="truncate px-4 pb-2 text-xs text-gray-500">{user.email}</p>
                  <div className="md:hidden">
                    {MAIN.map((m) => (
                      <MenuLink key={m.href} href={m.href}>
                        {m.label}
                      </MenuLink>
                    ))}
                    <hr className="my-2 border-gray-100" />
                  </div>
                  <MenuLink href="/trips">My trips</MenuLink>
                  <MenuLink href="/saved">Saved hotels</MenuLink>
                  <hr className="my-2 border-gray-100" />
                  <MenuLink href="/host">Host dashboard</MenuLink>
                  <MenuLink href="/host/hotels/new">List your hotel</MenuLink>
                  {user.role === "admin" && <MenuLink href="/admin">Admin panel</MenuLink>}
                  {user.role === "staff" && <MenuLink href="/admin">Staff panel</MenuLink>}
                  <hr className="my-2 border-gray-100" />
                  <form action={logout}>
                    <button type="submit" className="w-full px-4 py-2 text-left hover:bg-gray-50">
                      Log out
                    </button>
                  </form>
                </div>
              </details>
            </>
          ) : (
            <>
              <Link href="/tours" className="rounded-full px-3 py-2 font-medium hover:bg-gray-100 md:hidden">
                Tours
              </Link>
              <Link href="/login" className="rounded-full px-3 py-2 font-medium hover:bg-gray-100">
                Log in
              </Link>
              <Link href="/signup" className="rounded-full bg-rose-600 px-4 py-2 font-medium text-white hover:bg-rose-700">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

function MenuLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="block px-4 py-2 hover:bg-gray-50">
      {children}
    </Link>
  );
}
