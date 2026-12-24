import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/AccountForms";

export const metadata: Metadata = { title: "Forgot password", robots: NOINDEX };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto mt-12 max-w-md rounded-2xl border border-gray-200 p-8 shadow-sm">
      <h1 className="text-2xl font-semibold">Forgot your password?</h1>
      <p className="mb-6 mt-1 text-sm text-gray-600">Enter your email and we&apos;ll send you a link to choose a new one.</p>
      <ForgotPasswordForm />
      <p className="mt-6 text-center text-sm">
        <Link href="/login" className="font-semibold underline">
          Back to log in
        </Link>
      </p>
    </div>
  );
}
