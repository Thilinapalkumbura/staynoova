import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after, type NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { notifyWelcome } from "@/lib/notify";
import { fetchProfile, isProvider, providerEnabled } from "@/lib/oauth";
import { createSession } from "@/lib/session";

/** Google / Facebook redirect back here after the user approves. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  if (!isProvider(provider) || !providerEnabled(provider)) redirect("/login?error=provider");

  const jar = await cookies();
  const state = req.nextUrl.searchParams.get("state");
  const code = req.nextUrl.searchParams.get("code");
  const savedState = jar.get("oauth_state")?.value;
  const verifier = jar.get("oauth_verifier")?.value ?? "";
  const next = jar.get("oauth_next")?.value ?? "/";
  jar.delete("oauth_state");
  jar.delete("oauth_verifier");
  jar.delete("oauth_next");

  // The state cookie protects against forged callbacks (CSRF).
  if (!code || !state || !savedState || state !== savedState) redirect("/login?error=oauth");

  let profile;
  try {
    profile = await fetchProfile(provider, code, verifier);
  } catch (e) {
    console.error(`[oauth:${provider}]`, e);
    redirect("/login?error=oauth");
  }

  // 1. Already linked → sign in.
  const account = await prisma.account.findUnique({
    where: { provider_providerAccountId: { provider, providerAccountId: profile.id } },
  });
  let userId = account?.userId;

  if (!userId) {
    if (!profile.email || !profile.emailVerified) redirect("/login?error=email");
    // 2. Same verified email as an existing account → link it. 3. Otherwise create a new account.
    const existing = await prisma.user.findUnique({ where: { email: profile.email } });
    if (existing) {
      userId = existing.id;
      if (!existing.emailVerified) await prisma.user.update({ where: { id: existing.id }, data: { emailVerified: new Date() } });
    } else {
      const user = await prisma.user.create({
        data: { name: profile.name || profile.email.split("@")[0], email: profile.email, emailVerified: new Date() },
      });
      userId = user.id;
      after(() => notifyWelcome(user));
    }
    await prisma.account.create({ data: { userId, provider, providerAccountId: profile.id } });
  }

  await createSession(userId);
  redirect(next);
}
