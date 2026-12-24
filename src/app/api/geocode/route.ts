import { NextResponse, type NextRequest } from "next/server";
import { geocode } from "@/lib/geo";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { getCurrentUser } from "@/lib/session";

/** Address lookup for the hotel location picker (signed-in users only). */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!rateLimit(`geo:${user.id}:${await clientIp()}`, 30, 10 * 60_000)) {
    return NextResponse.json({ error: "Too many searches, please wait a moment." }, { status: 429 });
  }
  const places = await geocode(req.nextUrl.searchParams.get("q") ?? "");
  return NextResponse.json({ places });
}
