import { Facebook, Google } from "arctic";
import { appUrl } from "./email";

// Google and Facebook sign-in. Each provider is enabled only when its client ID and secret
// are set in the environment. Redirect URI to register with the provider:
//   {APP_URL}/auth/google/callback   and   {APP_URL}/auth/facebook/callback

export type Provider = "google" | "facebook";
export const PROVIDERS: Provider[] = ["google", "facebook"];
export const isProvider = (v: string): v is Provider => (PROVIDERS as string[]).includes(v);

const callback = (p: Provider) => `${appUrl()}/auth/${p}/callback`;

export function providerEnabled(p: Provider) {
  return p === "google"
    ? Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
    : Boolean(process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET);
}

export const google = () => new Google(process.env.GOOGLE_CLIENT_ID!, process.env.GOOGLE_CLIENT_SECRET!, callback("google"));
export const facebook = () =>
  new Facebook(process.env.FACEBOOK_CLIENT_ID!, process.env.FACEBOOK_CLIENT_SECRET!, callback("facebook"));

export type OAuthProfile = { id: string; email: string | null; emailVerified: boolean; name: string };

/** Exchanges the authorization code and reads the user's profile from the provider. */
export async function fetchProfile(p: Provider, code: string, codeVerifier: string): Promise<OAuthProfile> {
  if (p === "google") {
    const tokens = await google().validateAuthorizationCode(code, codeVerifier);
    const res = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { Authorization: `Bearer ${tokens.accessToken()}` },
    });
    if (!res.ok) throw new Error(`Google userinfo failed (${res.status})`);
    const u = (await res.json()) as { sub: string; email?: string; email_verified?: boolean; name?: string };
    return { id: u.sub, email: u.email?.toLowerCase() ?? null, emailVerified: u.email_verified === true, name: u.name ?? "" };
  }
  const tokens = await facebook().validateAuthorizationCode(code);
  const url = new URL("https://graph.facebook.com/v19.0/me");
  url.searchParams.set("fields", "id,name,email");
  url.searchParams.set("access_token", tokens.accessToken());
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Facebook profile failed (${res.status})`);
  const u = (await res.json()) as { id: string; email?: string; name?: string };
  // Facebook only returns emails that the user has confirmed.
  return { id: u.id, email: u.email?.toLowerCase() ?? null, emailVerified: Boolean(u.email), name: u.name ?? "" };
}
