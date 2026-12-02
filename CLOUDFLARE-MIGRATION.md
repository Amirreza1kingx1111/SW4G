# SW4G Cloudflare migration

## Safety rules
- The original Hatchable deployment remains the production fallback.
- Do not change the Telegram webhook until the Cloudflare deployment passes the full acceptance checklist.
- The original application files in `public/` are intentionally preserved.
- All migration work belongs on `cloudflare-migration`; do not merge to `main` until verified.

## Architecture
- Cloudflare Worker: `src/index.js`
- Static assets: existing `public/` directory, served by Workers Static Assets.
- Database: Cloudflare D1, schema in `migrations-cloudflare/`.
- Telegram Bot API integration: Worker environment secrets.
- Admin API: Cloudflare Access JWT validation.

## Required Cloudflare setup
1. Create a D1 database named `sw4g-production`.
2. Copy its database ID into `wrangler.jsonc` in place of `REPLACE_AFTER_CREATING_D1`.
3. Set `APP_URL` to the final Cloudflare URL (without a trailing slash).
4. Set Worker secrets securely in Cloudflare, never in Git:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_WEBHOOK_SECRET`
   - `CF_ACCESS_TEAM_DOMAIN` (for example, your-team.cloudflareaccess.com)
   - `CF_ACCESS_AUD` (the Access application's AUD tag)
   - `ADMIN_EMAIL` (optional exact email allowlist)
5. Create two Cloudflare Access self-hosted applications on the final hostname: one protecting exactly `/admin.html`, and one protecting `/api/admin/*`. Do not put the public storefront behind Access. Allow only the intended administrator identity in both policies. The Worker independently validates the Access JWT on admin API calls.
6. Apply D1 migrations before deploying the Worker.
7. Deploy to a temporary Cloudflare workers.dev URL first.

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
