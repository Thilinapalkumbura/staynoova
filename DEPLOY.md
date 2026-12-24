# Deploying Staynoova to staynoova.com

> **Hosting on Hetzner instead** (≈ $10/month, fixed price)? See [DEPLOY-HETZNER.md](DEPLOY-HETZNER.md). Use one guide or the other.

Stack: **Railway** (app + PostgreSQL, Singapore region) · **Cloudflare** (DNS for staynoova.com + R2 for photos) · **Resend** (email).
You create the accounts and enter secrets yourself in each dashboard — never commit them to Git.

Rough monthly cost to start: Railway ~$5–20 (usage-based), Cloudflare R2 and Resend free tiers. Check each provider's current pricing.

---

## 0. Before you start

- Push this project to a **private GitHub repository** (Railway deploys from GitHub).
- Make sure `.env` is **not** committed (it is in `.gitignore`).
- Have ready: a Cloudflare account (owns staynoova.com), and sign-ups for Railway (railway.com) and Resend (resend.com).

## 1. Railway: app + database

1. In Railway, **New Project → Deploy from GitHub repo** → pick the Staynoova repo.
2. In the same project, **+ New → Database → PostgreSQL**.
3. For both services, **Settings → Region → Southeast Asia (Singapore)**.
4. Open the app service → **Variables** and add:

   | Variable | Value |
   |---|---|
   | `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway reference to the database) |
   | `SESSION_SECRET` | output of `openssl rand -base64 48` (run in Terminal) |
   | `APP_URL` | `https://staynoova.com` |
   | `NODE_ENV` | `production` |
   | `GEOCODER_USER_AGENT` | `Staynoova/1.0 (https://staynoova.com)` |
   | `COMMISSION_PERCENT` | `15` (or your rate) |

   Email, photo and Google/Facebook variables are added in the steps below.
5. Deploy. `railway.json` tells Railway to: build with `npm run build`, run **database migrations** (`prisma migrate deploy`) before each release, start with `npm run start`, and only switch traffic once `/api/health` answers.
6. Open the Railway-generated URL (…up.railway.app) and check that the home page loads. It will be empty: production has **no demo data**.

> The server refuses to start on an `https://` APP_URL if `SESSION_SECRET` is missing, short, or the development value — that's intentional.

## 2. Domain: staynoova.com on Cloudflare

1. Railway → app service → **Settings → Networking → Custom Domain** → add `staynoova.com`, then also `www.staynoova.com`.
2. Railway shows a DNS target (a CNAME like `xxxx.up.railway.app`) and possibly a TXT verification record.
3. Cloudflare → staynoova.com → **DNS → Records**:
   - `CNAME` · name `@` · target = Railway's value · **Proxy: DNS only (grey cloud)** to start.
   - `CNAME` · name `www` · target = Railway's value · DNS only.
   - Add the `TXT` record if Railway asked for one.
4. Wait until Railway shows the domain as active with a certificate (minutes to an hour).
5. Optional later: turn the Cloudflare proxy (orange cloud) on and set **SSL/TLS → Full (strict)**. **At the same time** add the Railway variable `TRUSTED_IP_HEADER=cf-connecting-ip`, otherwise every visitor appears to come from a Cloudflare address and they share one login/sign-up rate limit.

## 3. First admin account

In Railway → app service → **⋯ → Shell** (or `railway run` locally with the Railway CLI):

```bash
npm run create-admin -- --email you@staynoova.com --name "Your Name"
```

Enter a strong password when asked, then log in at https://staynoova.com/login and open **/admin**.
Then add your countries, hotels (with rooms) and tours from the admin panel.

**Never run `npm run db:seed` or `npm run setup` against production** — the seed deletes all data (it refuses unless the database is local).

## 4. Photos: Cloudflare R2

1. Cloudflare → **R2** → **Create bucket** → name `staynoova-images`, location hint *Asia-Pacific*.
2. Bucket → **Settings → Custom Domains → Connect Domain** → `images.staynoova.com` (Cloudflare adds the DNS record).
3. R2 → **Manage API tokens → Create API token** → permission *Object Read & Write*, limited to `staynoova-images`. Copy the Access Key ID and Secret.
4. Railway variables:

   | Variable | Value |
   |---|---|
   | `S3_BUCKET` | `staynoova-images` |
   | `S3_REGION` | `auto` |
   | `S3_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` (shown on the R2 page) |
   | `S3_ACCESS_KEY_ID` | from step 3 |
   | `S3_SECRET_ACCESS_KEY` | from step 3 |
   | `S3_PUBLIC_URL` | `https://images.staynoova.com` |

Without these, uploads would be saved on the server's disk and **lost on the next deploy**.

## 5. Email: Resend

1. Resend → **Domains → Add Domain** → `staynoova.com`, region closest to you.
2. Resend lists DNS records (SPF/`TXT`, DKIM/`TXT` or `CNAME`, and an `MX` for the `send` subdomain). Add each one in **Cloudflare DNS** exactly as shown (DNS only). Wait for Resend to show **Verified**.
3. Resend → **API Keys → Create** (sending access).
4. Railway variables:

   | Variable | Value |
   |---|---|
   | `SMTP_HOST` | `smtp.resend.com` |
   | `SMTP_PORT` | `587` |
   | `SMTP_USER` | `resend` |
   | `SMTP_PASS` | the Resend API key |
   | `EMAIL_FROM` | `Staynoova <bookings@staynoova.com>` |

5. Recommended: Cloudflare DNS → add a `TXT` record `_dmarc` with `v=DMARC1; p=none; rua=mailto:you@staynoova.com`.
6. Check it: **Admin → Emails → Send test email to me**.

## 6. Google sign-in

1. https://console.cloud.google.com → new project “Staynoova”.
2. **APIs & Services → OAuth consent screen**: External; app name Staynoova; support email; authorized domain `staynoova.com`; scopes `openid`, `email`, `profile`. **Publish** the app when ready for everyone.
3. **Credentials → Create credentials → OAuth client ID → Web application**:
   - Authorized JavaScript origins: `https://staynoova.com` (and `http://localhost:3000` for local testing)
   - Authorized redirect URIs: `https://staynoova.com/auth/google/callback` (and `http://localhost:3000/auth/google/callback`)
4. Railway variables: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.

## 7. Facebook sign-in

1. https://developers.facebook.com/apps → **Create app** → use case *Authenticate and request data from users with Facebook Login*.
2. **Facebook Login → Settings → Valid OAuth Redirect URIs**: `https://staynoova.com/auth/facebook/callback`.
3. **App settings → Basic**: add privacy policy URL and terms URL on staynoova.com, app domain `staynoova.com`; switch the app to **Live**.
4. Railway variables: `FACEBOOK_CLIENT_ID` (App ID), `FACEBOOK_CLIENT_SECRET` (App Secret).

> Facebook and Google both require a public **privacy policy** page before going live.

## 8. After launch

- **Backups:** Railway → Postgres → **Backups**: enable scheduled backups.
- **Monitoring:** add a free uptime check (e.g. UptimeRobot / Better Stack) on `https://staynoova.com/api/health`.
- **Search engines:** add staynoova.com in Google Search Console and submit `https://staynoova.com/sitemap.xml`.
- **Maps:** the free OpenStreetMap tiles are fine to start; for heavy traffic switch to a tile provider (MapTiler, Stadia) in `src/components/map/`.

## Updating the site

**Release rule: only release code that passes `npm run verify`** (lint, typecheck, unit + integration tests with coverage minimums, browser + SEO tests). Every change ships with new or updated tests.

1. Locally: `npm run db:up`, then `npm run verify`. Fix anything that fails.
2. Push to GitHub. The **CI** workflow (`.github/workflows/ci.yml`) runs the same checks.
3. One-time setup so Railway never deploys a failing commit: Railway → your app service → **Settings → Source** → turn on **Wait for CI**. Railway then deploys a commit only after its GitHub checks pass.
4. Railway builds, applies any new migrations, health-checks and then switches traffic.
5. After the deploy: open `https://staynoova.com/api/health`, and once in a while check Google Search Console for crawl or indexing errors.

For schema changes, create a migration locally first:

```bash
npm run db:migrate -- --name describe_the_change   # creates prisma/migrations/…
```

and commit the new migration folder with the code.

## Troubleshooting

| Symptom | Check |
|---|---|
| Deploy fails health check | Railway → Deploy logs. “Unsafe production configuration” = fix `SESSION_SECRET` / `DATABASE_URL`. |
| Emails don't arrive | Admin → Emails shows `failed` + the error; Resend domain must be **Verified**. |
| Google “redirect_uri_mismatch” | The redirect URI in Google must exactly match `https://staynoova.com/auth/google/callback`, and `APP_URL` must be `https://staynoova.com`. |
| Photos disappear after deploy | R2 variables not set (step 4). |
