import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { consumeToken } from "@/lib/tokens";

/** Link from the verification email. */
export async function GET(req: NextRequest) {
  const userId = await consumeToken(req.nextUrl.searchParams.get("token") ?? "", "verify");
  if (!userId) redirect("/?verified=invalid");
  await prisma.user.update({ where: { id: userId }, data: { emailVerified: new Date() } });
  redirect("/?verified=1");
}
