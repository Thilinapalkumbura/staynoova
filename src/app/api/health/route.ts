import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Health check for the host (Railway) and uptime monitors: 200 when the app and database work. */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: "database unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
