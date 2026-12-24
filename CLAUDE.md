# Staynoova – working rules

## Tests come with every change
- Every new feature, bug fix or code change adds new tests or updates the existing ones **in the same change**:
  - logic, server actions, routes → `tests/unit` or `tests/integration` (Vitest, `staynoova_test` database)
  - anything a visitor sees or clicks, and anything affecting SEO → `e2e/` (Playwright, `staynoova_e2e` database)
- A change isn't done until its tests pass. Before calling something ready to release, run `npm run verify` (needs `npm run db:up`).
- Never delete, skip or weaken a test, or lower the coverage minimums in `vitest.config.ts`, just to make a release pass. If a test is wrong, fix it and say why.

## SEO
- Public pages (home, /hotels, /destinations, /tours and their detail pages) need a title, a 40–160 character description, a canonical URL (`alternates.canonical`) and Open Graph tags built with `openGraph()` from `src/lib/seo.ts`.
- Private pages (accounts, trips, saved, host, admin) use `robots: NOINDEX`, and their paths go in `src/app/robots.ts`.
- New public page types go in `src/app/sitemap.ts`, and get covered by `e2e/seo.spec.ts`.

## Security
- Every server action checks who is calling (`requireUser`/`requireAdmin`/`canManage`) before reading or changing data.
- Arguments bound to actions (`action.bind(null, id, "confirmed")`) can be altered by the caller: check them with `isOneOf` (`src/lib/guards.ts`) or zod, and re-check ownership from the database.
- Validate all form input with zod on the server; never trust prices, totals or roles sent by the browser.
- Uploads go through `checkImages` (type, size and file signature). User text is rendered as React text, never with `dangerouslySetInnerHTML`.
- Rate-limit anything that sends email or can be brute-forced; use `clientIp()`, never read X-Forwarded-For directly.
- Keep the security headers in `next.config.ts`; if a page needs a new external source, widen the CSP narrowly and update `e2e/security.spec.ts`.

## Deployment
- Production runs on one Hetzner server (DEPLOY-HETZNER.md): `Dockerfile`, `docker-compose.prod.yml`, `deploy/hetzner/`. Railway (DEPLOY.md) is the documented alternative.
- GitHub Actions deploys only after CI passes, including `deploy/hetzner/smoke-test.sh` (a full deployment rehearsal). Changes to the Dockerfile, compose file or deploy scripts must keep `npm run test:deploy` passing, and new deploy behaviour gets a check in `smoke-test.sh`.
- Nothing may need the database at build time (the Docker build has none).
- Migrations must be backward compatible within a release: rollbacks swap the app, not the database.

## Other
- Don't commit unless asked.
- Never run the seed against a non-local database.
