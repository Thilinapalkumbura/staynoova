# Staynoova – hotel booking engine

Staynoova — hotels country by country, plus day-by-day tours. Built with Next.js 15 (App Router, server actions), Prisma + PostgreSQL and Tailwind CSS 4.

## Features

- **Countries** – each country has a page with its hotels, cities and tours (`/destinations`).
- **Hotels with room types** – Standard / Deluxe / Suite etc., each with its own price, capacity and number of rooms. Availability is counted night by night.
- **Search** – destination, country, dates, guests, hotel type, stars, price and facilities; only hotels with free rooms for your dates are shown.
- **Booking requests** – guests request a room type for their dates; the rooms are held while the hotel's host (or an admin) confirms or declines.
- **Tours (itineraries)** – admin-made, day-by-day trips with a hotel for each night; customers send a request with a start date and number of travelers, and the admin confirms.
- **My trips** – hotel stays and tour requests with their status; cancel or withdraw; review hotels after a stay.
- **Hosts** – any user can list a hotel, manage its rooms and answer booking requests from the host dashboard.
- **Admin panel** (`/admin`) – manage countries, hotels and rooms (any host), tours, hotel bookings (incl. creating one for a guest), tour requests, users and reviews. Photo upload everywhere.
- **Email notifications** – booking/tour requests, confirmations, declines and cancellations go to guests, hosts and admins; welcome email on sign-up. Every email is listed in Admin → Emails.
- **Maps** (OpenStreetMap, no API key) – hotel location, map view in search, country maps, tour route maps, and a click-to-place location picker for hotels.
- **Accounts** – email + password (bcrypt), **Google and Facebook sign-in**, email confirmation, password reset, and rate limiting on login/sign-up/reset.
- **Pricing & availability** – seasonal prices per room type, blocked dates (maintenance / outside bookings), night-by-night availability.
- **Request expiry** – unanswered hotel requests expire after 48 h (configurable) and release the rooms; both sides are emailed.
- **Cancellation policies** – Flexible / Moderate / Strict per hotel; guests can cancel online until the deadline, hosts and admins always.
- **Messages** – guest ↔ hotel conversation on every booking, with email notifications.
- **Tours** – optional fixed departure dates and a maximum group size per date.
- **Address search** – hosts find a hotel's position by address; guests can search for a place ("Galle Fort") and see hotels nearby.
- **Currency** – show prices in USD, EUR, GBP, LKR, INR, JPY or AUD (approximate fixed rates; bookings are in USD).
- **Admin reports** – revenue by month, occupancy for the next 30 days, revenue by country, host earnings after commission, CSV export.
- **SEO** – sitemap, robots.txt, Open Graph previews and schema.org data for hotels and tours.

## Getting started

Requirements: Node.js 20+, Docker Desktop (for the local PostgreSQL database).

```bash
npm install
cp .env.example .env   # local defaults work as-is
npm run setup          # start Postgres (Docker), create the tables, load demo data
npm run dev
```

Open http://localhost:3000. Demo accounts (password `password123`):

- `admin@staynoova.test` – admin; open the **Admin** link in the top bar
- `guest@staynoova.test` – has a past stay to review, an upcoming stay, a pending hotel request and a pending tour request
- `host1@staynoova.test` – hosts several hotels with booking requests to answer

Re-run `npm run db:seed` any time to reset the demo data (local database only — the seed refuses to run against any other database).

### Admins

- **First admin on a new database:** `npm run create-admin -- --email you@example.com --name "Your Name"` (asks for a password). Running it with an existing email promotes that account to admin.
- **More users/admins:** Admin → Users → *Add a user or admin*. Give a password, or leave it empty to email an invitation (valid 7 days) so the person sets their own.
- **Locked-out users:** Admin → Users → *Send password link*.

### Sending real emails

Without SMTP settings, emails are only recorded (see **Admin → Emails**). To deliver them, set these in `.env` (any SMTP provider works: Gmail app password, Resend, Mailgun, Amazon SES…):

```bash
SMTP_HOST="smtp.example.com"
SMTP_PORT="587"
SMTP_USER="..."
SMTP_PASS="..."
EMAIL_FROM="Staynoova <bookings@yourdomain.com>"
APP_URL="https://yourdomain.com"   # used for links in emails
```

### Google and Facebook sign-in

The buttons are shown greyed out until you add credentials to `.env`:

- **Google** – create an OAuth client (Web application) at https://console.cloud.google.com/apis/credentials, add the redirect URI `{APP_URL}/auth/google/callback`, then set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
- **Facebook** – create an app at https://developers.facebook.com/apps with "Facebook Login", add `{APP_URL}/auth/facebook/callback` as a valid OAuth redirect URI, then set `FACEBOOK_CLIENT_ID` (App ID) and `FACEBOOK_CLIENT_SECRET` (App Secret).

If someone signs in with Google/Facebook using the same verified email as an existing account, the two are linked. Instagram sign-in isn't offered: Instagram no longer provides consumer login for websites.

### Photo storage

Without settings, uploads are saved in `./uploads`. For production set `S3_BUCKET`, `S3_PUBLIC_URL` and credentials (works with AWS S3, Cloudflare R2, DigitalOcean Spaces, MinIO — see `.env.example`).

### Database

PostgreSQL everywhere: a local Docker container (`docker-compose.yml`, port 5434) for development and tests, and Railway's managed Postgres in production. Schema changes go through migrations in `prisma/migrations` (`npm run db:migrate -- --name …`). `npm run db:up` / `npm run db:down` start and stop the local database.

**Deploying to staynoova.com: see [DEPLOY.md](DEPLOY.md).**

### Maps

Maps use free OpenStreetMap tiles, which is fine for development and small sites. For a busy production site, switch the tile URL in `src/components/map/` to a tile provider (e.g. MapTiler, Stadia, Mapbox) per the OpenStreetMap tile usage policy.

## Tests

**Before every release, `npm run verify` must pass.** It runs lint, the typecheck, the unit and integration tests (with coverage minimums) and the browser + SEO tests. GitHub Actions runs the same check on every push (`.github/workflows/ci.yml`).

```bash
npm run verify          # the full release check (needs Docker running: npm run db:up)
npm test                # unit + integration tests, once
npm run test:watch      # re-run on file changes
npm run test:coverage   # with a coverage report (HTML in ./coverage); fails below the minimums
npm run test:e2e        # browser + SEO tests (builds the app, ~2–3 min)
npm run test:e2e:ui     # the same, in Playwright's UI, to watch or debug a test
npm run test:e2e:report # open the last browser-test report
npm run test:deploy     # Hetzner deployment rehearsal: deploy, HTTPS, backup/restore, automatic rollback (≈ 5–10 min)
```

**Every new feature or change comes with new or updated tests**, in the same change. The coverage minimums in `vitest.config.ts` make `verify` fail if new code isn't tested; raise them as coverage grows, never lower them to get a release through.

Tests use [Vitest](https://vitest.dev) and a **separate PostgreSQL database** (`staynoova_test` in the local Docker container, rebuilt from the migrations on every run — start it with `npm run db:up`), so your dev data is never touched. Next.js request APIs (cookies, redirects, `after()`) are replaced with in-memory versions in `tests/setup.ts`; external services (Google, Facebook, OpenStreetMap, SMTP, S3) are mocked.

- `tests/unit` – pure logic: dates, seasonal pricing, cancellation policies, currency, commission, search parsing, form validation, uploads, distances, rate limiting.
- `tests/integration` – server actions and routes against the test database: sign-up/login/verification/password reset, Google & Facebook sign-in, availability and booking requests, expiry, cancellations, tours, host hotel/room/rate/block management, admin (countries, tours, bookings, users), messages, reviews, favorites, emails, CSV export, sitemap.
- `e2e/` – browser tests with [Playwright](https://playwright.dev). They build the app for production, start it on port 3100 against a third database (`staynoova_e2e`, reset and loaded with the demo data each run) and use it in Chrome like a visitor would:
  - `public` – home, navigation, search, hotel/country/tour pages, currency, 404s, health check
  - `auth` – sign-up, email confirmation, login/logout, safe redirects, password reset
  - `booking` – request → host confirms/declines, guest withdraws, messages, sold-out dates, privacy of bookings
  - `tours` – tour request → admin confirms
  - `host` – dashboard with several hotels, creating a hotel and room type, no access to other hosts' hotels
  - `admin` – every admin section loads, adding a country, CSV export, who can open what
  - `favorites-reviews` – saving hotels, reviewing after a stay
  - `seo` – titles, descriptions, canonical URLs, Open Graph/Twitter tags, one h1, image alt text, schema.org data (WebSite, Hotel, TouristTrip), noindex on private pages, robots.txt, sitemap.xml (every URL works and is its own canonical), security headers
  - `security` – Content-Security-Policy and other headers (and that they break no page), session cookie flags, forged sessions, scripts typed into reviews/messages shown as text, sandboxed email preview, no access to project files or uploads outside the folder, no stack traces
  - `mobile` – pages fit a phone screen; search works on a phone
- `tests/integration/security.test.ts` – sessions end when the password changes, tampered action arguments are refused, login doesn't reveal which emails exist.

## Project layout

- `src/app` – routes (`/`, `/hotels`, `/hotels/[id]`, `/destinations`, `/tours`, `/trips`, `/saved`, `/host`, `/admin`, …)
- `src/actions` – server actions (auth, bookings, tours, hotels, admin, favorites, reviews)
- `src/lib` – database client, session, search parsing, formatting helpers
- `src/components` – UI components
- `prisma` – schema and seed script

Uploaded photos are stored in `./uploads` and served from `/uploads/...`. For production, switch the Prisma datasource to PostgreSQL and set `DATABASE_URL` and `SESSION_SECRET`.
