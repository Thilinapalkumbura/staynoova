// Checks the configuration when the server starts. On the live site (APP_URL is https),
// unsafe settings stop the server instead of running insecurely; missing optional services
// only produce warnings.

export function checkEnvironment(env: Record<string, string | undefined> = process.env) {
  const live = (env.APP_URL ?? "").startsWith("https://");
  const errors: string[] = [];
  const warnings: string[] = [];

  const secret = env.SESSION_SECRET ?? "";
  if (secret.length < 32) errors.push("SESSION_SECRET must be at least 32 characters.");
  if (secret.includes("dev-only") || secret.includes("change-me")) errors.push("SESSION_SECRET is still the development value. Generate a new one.");
  if (!env.DATABASE_URL?.startsWith("postgres")) errors.push("DATABASE_URL must be a PostgreSQL connection string.");

  if (!env.SMTP_HOST) warnings.push("SMTP_HOST is not set: emails will only be logged (Admin → Emails), not delivered.");
  if (!env.S3_BUCKET || !env.S3_PUBLIC_URL) warnings.push("S3_BUCKET/S3_PUBLIC_URL are not set: uploaded photos are saved on the server disk and may be lost on redeploy.");
  if (!env.GEOCODER_USER_AGENT) warnings.push("GEOCODER_USER_AGENT is not set: address search should identify your site (OpenStreetMap policy).");

  if (live && errors.length) {
    throw new Error(`Unsafe production configuration:\n- ${errors.join("\n- ")}`);
  }
  for (const w of live ? warnings : []) console.warn(`[config] ${w}`);
  return { live, errors, warnings };
}
