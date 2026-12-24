const STYLES: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-green-100 text-green-800",
  completed: "bg-blue-100 text-blue-800",
  rejected: "bg-red-100 text-red-700",
  cancelled: "bg-gray-100 text-gray-600",
  expired: "bg-gray-100 text-gray-600",
  admin: "bg-purple-100 text-purple-800",
  staff: "bg-sky-100 text-sky-800",
  user: "bg-gray-100 text-gray-700",
  published: "bg-green-100 text-green-800",
  draft: "bg-gray-100 text-gray-600",
};

const LABELS: Record<string, string> = { pending: "Awaiting confirmation" };

export function StatusBadge({ status, long = false }: { status: string; long?: boolean }) {
  return (
    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium capitalize ${STYLES[status] ?? STYLES.user}`}>
      {(long && LABELS[status]) || status}
    </span>
  );
}

/** Confirmed stays whose checkout has passed are shown as completed. */
export const displayStatus = (status: string, end: Date, today: Date) =>
  status === "confirmed" && end <= today ? "completed" : status;
