/**
 * Arguments bound to a server action (e.g. `respondToBooking.bind(null, id, "confirmed")`) come back
 * from the browser and can be changed by anyone calling the action directly, so TypeScript types
 * are not enough: check them at runtime.
 */
export function isOneOf<const T extends readonly string[]>(value: unknown, allowed: T): value is T[number] {
  return typeof value === "string" && (allowed as readonly string[]).includes(value);
}
