import { generateCodeVerifier, generateState } from "arctic";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { facebook, google, isProvider, providerEnabled } from "@/lib/oauth";

const COOKIE = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 600 };

/** Starts Google / Facebook sign-in. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider) || !providerEnabled(provider)) redirect("/login?error=provider");

  const next = req.nextUrl.searchParams.get("next") ?? "/";
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url =
    provider === "google"
      ? google().createAuthorizationURL(state, verifier, ["openid", "profile", "email"])
      : facebook().createAuthorizationURL(state, ["email", "public_profile"]);

  const jar = await cookies();
  jar.set("oauth_state", state, COOKIE);
  jar.set("oauth_verifier", verifier, COOKIE);
  jar.set("oauth_next", next.startsWith("/") && !next.startsWith("//") ? next : "/", COOKIE);
  redirect(url.toString());
}
