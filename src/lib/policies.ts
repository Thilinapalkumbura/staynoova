import { addDays, fmtDate } from "./format";

// Cancellation policies. There are no payments yet, so "free cancellation" means the guest can
// cancel online until the deadline; after it they must contact the hotel. Pending requests can
// always be withdrawn, and hosts/admins can always cancel.

export const POLICIES = {
  flexible: { label: "Flexible", days: 1, text: "Free cancellation until 1 day before check-in." },
  moderate: { label: "Moderate", days: 5, text: "Free cancellation until 5 days before check-in." },
  strict: { label: "Strict", days: 14, text: "Free cancellation until 14 days before check-in." },
} as const;
export type Policy = keyof typeof POLICIES;

export const isPolicy = (v: unknown): v is Policy => typeof v === "string" && v in POLICIES;
export const policyOf = (v: string): (typeof POLICIES)[Policy] => POLICIES[isPolicy(v) ? v : "flexible"];

/** Last day the guest can cancel a confirmed booking online. */
export const cancelDeadline = (policy: string, checkIn: Date) => addDays(checkIn, -policyOf(policy).days);

export function guestCanCancel(policy: string, booking: { status: string; checkIn: Date }, today: Date) {
  if (booking.status === "pending") return booking.checkIn >= today;
  if (booking.status !== "confirmed") return false;
  return today <= cancelDeadline(policy, booking.checkIn);
}

export const deadlineText = (policy: string, checkIn: Date) =>
  `Free cancellation until ${fmtDate(cancelDeadline(policy, checkIn))}.`;
