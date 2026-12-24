import type { Metadata } from "next";
import { openGraph, SITE_DESCRIPTION } from "@/lib/seo";
import { Geist } from "next/font/google";
import { Suspense } from "react";
import { VerifyEmailBanner } from "@/components/AccountForms";
import { CurrencyProvider } from "@/components/Currency";
import { Flash } from "@/components/Flash";
import { Navbar } from "@/components/Navbar";
import { getCurrency } from "@/lib/currency-server";
import { getCurrentUser } from "@/lib/session";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: { default: "Staynoova – Hotels and tours, country by country", template: "%s · Staynoova" },
  description: SITE_DESCRIPTION,
  openGraph: openGraph({}),
  twitter: { card: "summary_large_image" },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [user, currency] = await Promise.all([getCurrentUser(), getCurrency()]);
  return (
    <html lang="en">
      <body className={`${geistSans.variable} min-h-screen bg-white font-sans text-gray-900 antialiased`}>
        <CurrencyProvider code={currency}>
        <Navbar />
        <Suspense>
          <Flash />
        </Suspense>
        {user && !user.emailVerified && <VerifyEmailBanner email={user.email} />}
        <main className="mx-auto max-w-7xl px-4 pb-16 sm:px-6">{children}</main>
        </CurrencyProvider>
      </body>
    </html>
  );
}
