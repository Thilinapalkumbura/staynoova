import Link from "next/link";

export default function NotFound() {
  return (
    <div className="py-24 text-center">
      <p className="text-6xl font-bold text-rose-600">404</p>
      <h1 className="mt-4 text-2xl font-semibold">We can&apos;t find that page</h1>
      <p className="mt-2 text-gray-600">It may have been removed, or the link may be wrong.</p>
      <Link href="/" className="mt-6 inline-block rounded-lg bg-gray-900 px-5 py-3 font-semibold text-white">
        Back to home
      </Link>
    </div>
  );
}
