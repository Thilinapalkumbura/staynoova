import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";

// Private pages: keep every page under this folder out of search results.
export const metadata: Metadata = { robots: NOINDEX };

export default function PrivateLayout({ children }: { children: React.ReactNode }) {
  return children;
}
