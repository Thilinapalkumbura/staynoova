import type { Metadata } from "next";
import { NOINDEX } from "@/lib/seo";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/AuthForm";
import { providerEnabled } from "@/lib/oauth";
import { getCurrentUser } from "@/lib/session";

export const metadata: Metadata = { title: "Sign up", robots: NOINDEX };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const safe = next?.startsWith("/") && !next.startsWith("//") ? next : "/";
  if (await getCurrentUser()) redirect(safe);
  return (
    <AuthForm
      mode="signup"
      next={safe}
      oauthError={error}
      providers={{ google: providerEnabled("google"), facebook: providerEnabled("facebook") }}
    />
  );
}
