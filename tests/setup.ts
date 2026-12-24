import { beforeEach, vi } from "vitest";
import { clearAfter, cookieJar, NotFoundError, RedirectError, requestHeaders, scheduleAfter } from "./helpers/next";

// Replace the Next.js runtime APIs with in-memory versions (see helpers/next.ts).
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name)! } : undefined),
    set: (name: string, value: string) => void cookieJar.set(name, value),
    delete: (name: string) => void cookieJar.delete(name),
  }),
  headers: async () => ({ get: (name: string) => requestHeaders.get(name.toLowerCase()) ?? null }),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new RedirectError(url);
  },
  notFound: () => {
    throw new NotFoundError();
  },
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));

vi.mock("next/server", () => ({
  after: (fn: () => unknown) => scheduleAfter(fn),
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) =>
      new Response(JSON.stringify(body), { status: init?.status ?? 200, headers: { "content-type": "application/json" } }),
  },
}));

beforeEach(async () => {
  cookieJar.clear();
  clearAfter();
  const { resetRateLimits } = await import("@/lib/rateLimit");
  resetRateLimits();
});
