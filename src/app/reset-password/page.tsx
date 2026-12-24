import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/AccountForms";
import { peekToken } from "@/lib/tokens";

export const metadata: Metadata = { title: "Reset password", robots: NOINDEX };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token = "" } = await searchParams;
  const valid = await peekToken(token, ["reset", "invite"]);
  return (
    <div className="mx-auto mt-12 max-w-md rounded-2xl border border-gray-200 p-8 shadow-sm">
      <h1 className="text-2xl font-semibold">Choose a new password</h1>
      {valid ? (
        <div className="mt-6">
          <ResetPasswordForm token={token} />
        </div>
      ) : (
        <p className="mt-4 text-gray-700">
          This link is invalid or has expired.{" "}
          <Link href="/forgot-password" className="font-semibold underline">
            Request a new one
          </Link>
          .
        </p>
      )}
    </div>
  );
}
