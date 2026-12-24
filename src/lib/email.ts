import nodemailer, { type Transporter } from "nodemailer";
import { prisma } from "./db";

// Sends email over SMTP when SMTP_HOST is set; otherwise only records it in the EmailLog
// table (visible in Admin → Emails) so the flows can be tested without a mail account.
// Every email is logged either way.

let transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (transporter !== undefined) return transporter;
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  transporter = host
    ? nodemailer.createTransport({
        host,
        port,
        // 465 is TLS from the start. 587 must upgrade with STARTTLS, so the password is never
        // sent in the clear (Hetzner blocks outgoing 465, so production uses 587).
        secure: port === 465,
        requireTLS: port === 587,
        auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
      })
    : null;
  return transporter;
}

export const appUrl = () => (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export type EmailContent = {
  subject: string;
  heading: string;
  /** Paragraphs of plain text (escaped for HTML). */
  lines: string[];
  /** Label/value rows shown as a small table. */
  details?: [string, string][];
  cta?: { label: string; path: string };
};

function render({ heading, lines, details = [], cta }: EmailContent) {
  const url = cta ? appUrl() + cta.path : null;
  const text = [
    heading,
    "",
    ...lines,
    ...(details.length ? ["", ...details.map(([k, v]) => `${k}: ${v}`)] : []),
    ...(url ? ["", `${cta!.label}: ${url}`] : []),
    "",
    "— Staynoova",
  ].join("\n");

  const rows = details
    .map(
      ([k, v]) =>
        `<tr><td style="padding:4px 16px 4px 0;color:#6b7280">${escapeHtml(k)}</td><td style="padding:4px 0;font-weight:600">${escapeHtml(v)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
<div style="max-width:560px;margin:0 auto;padding:24px">
<p style="color:#e11d48;font-size:20px;font-weight:700;margin:0 0 16px">⌂ staynoova</p>
<div style="background:#fff;border-radius:16px;padding:28px">
<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(heading)}</h1>
${lines.map((l) => `<p style="line-height:1.5;margin:0 0 12px">${escapeHtml(l)}</p>`).join("")}
${rows ? `<table style="margin:16px 0;font-size:14px;border-collapse:collapse">${rows}</table>` : ""}
${url ? `<p style="margin:24px 0 0"><a href="${escapeHtml(url)}" style="background:#e11d48;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:600;display:inline-block">${escapeHtml(cta!.label)}</a></p>` : ""}
</div>
<p style="color:#9ca3af;font-size:12px;margin:16px 0 0">You're receiving this because of activity on your Staynoova account.</p>
</div></body></html>`;
  return { text, html };
}

/** Sends (or logs) one email. Never throws: email problems must not break bookings. */
export async function sendEmail(to: string, content: EmailContent) {
  const { text, html } = render(content);
  const t = getTransporter();
  let status = "logged";
  let error = "";
  if (t) {
    try {
      await t.sendMail({ from: process.env.EMAIL_FROM ?? "Staynoova <no-reply@staynoova.test>", to, subject: content.subject, text, html });
      status = "sent";
    } catch (e) {
      status = "failed";
      error = e instanceof Error ? e.message : String(e);
      console.error(`[email] failed to send "${content.subject}" to ${to}:`, error);
    }
  } else if (process.env.NODE_ENV !== "production") {
    console.log(`[email] (SMTP not configured, logged only) to=${to} subject="${content.subject}"`);
  }
  try {
    await prisma.emailLog.create({ data: { to, subject: content.subject, text, html, status, error } });
  } catch (e) {
    console.error("[email] could not write email log:", e);
  }
}
