import type { Metadata } from "next";
import { sendTestEmail } from "@/actions/admin";
import { TestEmailButton } from "@/components/admin/TestEmailButton";
import { PageHeader, SearchBox } from "@/components/admin/ui";
import { prisma } from "@/lib/db";
import { plural } from "@/lib/format";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Emails" };

const STATUS_STYLE: Record<string, string> = {
  sent: "bg-green-100 text-green-800",
  logged: "bg-blue-100 text-blue-800",
  failed: "bg-red-100 text-red-700",
};

export default async function AdminEmails({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  await requireAdmin();
  const term = ((await searchParams).q ?? "").trim();
  const emails = await prisma.emailLog.findMany({
    where: term ? { OR: [{ to: { contains: term, mode: "insensitive" } }, { subject: { contains: term, mode: "insensitive" } }] } : {},
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  const smtp = Boolean(process.env.SMTP_HOST);

  return (
    <>
      <PageHeader title="Emails" sub={`${plural(emails.length, "email")} (latest 200)`} action={<TestEmailButton action={sendTestEmail} />} />
      <p className={`mb-6 rounded-xl px-4 py-3 text-sm ${smtp ? "bg-green-50 text-green-900" : "bg-blue-50 text-blue-900"}`}>
        {smtp ? (
          <>Emails are being sent through SMTP ({process.env.SMTP_HOST}).</>
        ) : (
          <>
            SMTP isn&apos;t configured, so emails are <strong>logged here only</strong> and not delivered. Set <code>SMTP_HOST</code>,{" "}
            <code>SMTP_PORT</code>, <code>SMTP_USER</code>, <code>SMTP_PASS</code> and <code>EMAIL_FROM</code> in <code>.env</code> to send
            them for real.
          </>
        )}
      </p>
      <SearchBox placeholder="Search recipient or subject" defaultValue={term} />
      {emails.length === 0 ? (
        <p className="rounded-2xl border border-gray-200 p-8 text-center text-gray-500">No emails yet.</p>
      ) : (
        <ul className="divide-y divide-gray-100 rounded-2xl border border-gray-200">
          {emails.map((e) => (
            <li key={e.id}>
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-3 px-4 py-3 hover:bg-gray-50">
                  <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLE[e.status] ?? ""}`}>{e.status}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{e.subject}</span>
                  <span className="text-sm text-gray-500">{e.to}</span>
                  <span className="text-xs text-gray-400">
                    {e.createdAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })}
                  </span>
                </summary>
                <div className="border-t border-gray-100 bg-gray-50 p-4">
                  {e.error && <p className="mb-3 text-sm text-red-700">Error: {e.error}</p>}
                  {/* Rendered in a sandboxed frame so email HTML can't affect the admin page. */}
                  <iframe title={e.subject} srcDoc={e.html} sandbox="" className="h-[480px] w-full rounded-lg border border-gray-200 bg-white" />
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
