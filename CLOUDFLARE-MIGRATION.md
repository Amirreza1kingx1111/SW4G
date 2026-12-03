# SW4G Cloudflare migration

## Safety rules
- The original Hatchable deployment remains the production fallback.
- Do not change the Telegram webhook until the Cloudflare deployment passes the full acceptance checklist.
- The original application files in `public/` are intentionally preserved.
- All migration work belongs on `cloudflare-migration`; do not merge to `main` until verified.
- Never apply remote D1 migrations or deploy the Worker as part of routine CI.

## Architecture
- Cloudflare Worker: `src/index.js`
- Worker name: `sw4g-store`
- Static assets: existing `public/` directory, served by Workers Static Assets.
- Database: Cloudflare D1, schema in `migrations-cloudflare/`.
- Telegram Bot API integration: Worker environment secrets.
- Admin API: Cloudflare Access JWT validation.

## Configured D1 target
- Database name: `sw4g-production`
- Database ID is configured in `wrangler.jsonc`.
- Binding: `DB`
- Migration directory: `migrations-cloudflare/`

The D1 identifier in source configuration is not proof that the database exists in the currently connected Cloudflare account. Before any remote operation, verify the database name and ID in the intended account and take a backup.

## Required Cloudflare setup
1. Verify the configured D1 database exists in the intended Cloudflare account.
2. Confirm `APP_URL` in `wrangler.jsonc` matches the temporary or final Worker URL.
3. Set Worker secrets securely in Cloudflare, never in Git:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_WEBHOOK_SECRET`
   - `CF_ACCESS_TEAM_DOMAIN` (for example, your-team.cloudflareaccess.com)
   - `CF_ACCESS_AUD` (the Access application's AUD tag)
   - `ADMIN_EMAIL` (optional exact email allowlist)
4. Create two Cloudflare Access self-hosted applications on the test hostname: one protecting exactly `/admin.html`, and one protecting `/api/admin/*`. Do not put the public storefront behind Access. Allow only the intended administrator identity in both policies. The Worker independently validates the Access JWT on admin API calls.
5. Take and verify a D1 backup before applying any remote migration.
6. Apply migrations to a separate staging database first.
7. Deploy to a temporary Cloudflare workers.dev URL and complete the acceptance checklist.

## Migration policy
- `0001_initial.sql` creates the core catalog, orders, support, claims, and Telegram update tables.
- `0002_operational_integrity.sql` adds order-event history, administrator audit logs, and product price history.
- Migrations are additive. Do not edit an already-applied migration; create a new numbered migration instead.
- CI applies migrations only to a local D1 database and performs a Worker dry run. It does not deploy or touch remote D1.

## Important
The former Hatchable admin permission model does not exist on Cloudflare. Cloudflare Access replaces it. The admin page must be protected by the Access application, and admin API requests are separately checked by the Worker.

The existing Telegram Mini App frontend uses same-origin `/api/*` paths. Those paths are implemented by the Worker. The current bot's webhook remains on Hatchable until Cloudflare is tested.

## Acceptance checklist before cutover
- Public catalog returns HTTP 200 and an empty catalog when no products exist.
- Unauthenticated admin API returns HTTP 401.
- Authenticated admin dashboard/products/orders/tickets endpoints work.
- Mini App initData verification and channel membership check work from Telegram.
- Ticket creation, daily claim, and order history work.
- Invoice creation returns an XTR invoice URL.
- Pre-checkout validation rejects invalid amount/user/payload.
- Successful payment updates exactly one order and delivery status.
- Duplicate Telegram updates are idempotent.
- Static site, CSS, JS, SVGs, PWA manifest and service worker load without visual changes.
- Only after all tests pass should the webhook be switched to the Cloudflare endpoint.

## Notes
The existing Hatchable Postgres schema and D1 SQLite schema are not interchangeable. D1 has a dedicated SQLite migration. The D1 schema also aligns product categories with the seven categories already offered by the admin form/API.
