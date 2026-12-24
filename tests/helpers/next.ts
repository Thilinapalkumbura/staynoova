// In-memory stand-ins for the Next.js request APIs used by server actions and routes.

/** Cookies of the "current request". */
export const cookieJar = new Map<string, string>();
/** Headers of the "current request". */
export const requestHeaders = new Map<string, string>([["x-forwarded-for", "203.0.113.1"]]);

/** Work scheduled with `after()`; run it with flushAfter(). */
const afterQueue: (() => unknown)[] = [];
export const scheduleAfter = (fn: () => unknown) => {
  afterQueue.push(fn);
};
export async function flushAfter() {
  while (afterQueue.length) await afterQueue.shift()!();
}
export const clearAfter = () => {
  afterQueue.length = 0;
};

export class RedirectError extends Error {
  constructor(public url: string) {
    super(`NEXT_REDIRECT ${url}`);
  }
}
export class NotFoundError extends Error {
  constructor() {
    super("NEXT_NOT_FOUND");
  }
}

/** Runs an action that should redirect and returns the redirect URL. */
export async function expectRedirect(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof RedirectError) return e.url;
    throw e;
  }
  throw new Error("Expected a redirect, but the action returned normally");
}
