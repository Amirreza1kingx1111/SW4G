# SW4G Release Gates

SW4G is a Telegram-first digital storefront. The existing Hatchable deployment is the current production baseline. This repository is a migration and engineering workspace; commits here do not automatically change the live Hatchable application.

## Product invariants

- Storefront and bot use one catalog and one order system.
- Telegram digital-goods checkout uses Telegram Stars only, with currency `XTR`.
- An order is paid only after the backend receives Telegram's `successful_payment` update.
- The pre-checkout handler must validate payload, user, currency, and exact amount.
- Channel membership is checked server-side for gated actions.
- Product descriptions, prices, and delivery mode must be visible before checkout.
- Daily check-in is a free, fixed, non-cash point. It is not a paid spin, lottery, or wallet balance.
- Never commit bot tokens, webhook secrets, database credentials, or service-role keys.

## Local contract verification

Run from the repository root with Node.js:

```sh
node scripts/verify-contracts.mjs
```

This dependency-free check verifies:
- Admin form, product API, and database migration category lists match.
- PWA manifest icons exist.
- Every static app-shell asset listed by the service worker exists.
- Required Hatchable secret declarations exist.
- No Telegram bot-token-shaped string is present in source files.

This is a static contract check, not a substitute for database, Telegram, browser, or payment integration tests.

## Required release sequence

1. Review the diff and confirm no existing production file or setting is being overwritten unintentionally.
2. Apply database migrations to a non-production database first. Confirm the schema and existing product rows.
3. Run the static contract check.
4. Exercise catalog loading, language switching, category filters, and responsive layout in a real browser and Telegram Mini App.
5. Configure `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` only in the hosting provider's secret manager.
6. Confirm the bot is an administrator of `@Lil_SW4G` with permission to inspect membership.
7. Configure the webhook and verify Telegram reports it as active.
8. Test a real low-value Stars purchase in a controlled test flow. Verify pre-checkout validation, one paid order, and one delivery outcome. Never mark an order paid from a client callback.
9. Test duplicate webhook delivery, invalid payloads, wrong amount, wrong user, and failed delivery recovery.
10. Verify support ticket rate limits, admin authorization, order privacy, and user-specific order history.
11. Test PWA installation, offline shell behavior, cache refresh after a version bump, and low-memory Android performance.
12. Promote only after all checks pass and a rollback path is documented.

## Known engineering gaps to close before public launch

- The product category constraint in the original baseline migration did not include all categories already accepted by the admin form and API. Migration `0002_expand_product_categories.sql` fixes the schema contract, but it must still be applied to the intended database.
- The live Hatchable project and this GitHub migration workspace are separate until deployment is deliberately configured and verified.
- The catalog is intentionally empty until real products, prices, fulfillment rules, and support expectations are configured.
- Payment delivery needs an explicit operational retry/reconciliation procedure. A successful Telegram payment must never be silently lost or fulfilled twice.
- The daily claim endpoint records a check-in and returns one point, but there is not yet a persistent points ledger or balance UI. Do not market points as redeemable value.
- The existing UI has basic loading and error feedback; performance and accessibility still require real-device testing, especially on older Android hardware.

## Performance guardrails

- Keep API responses bounded and paginated as datasets grow.
- Avoid loading product images eagerly; preserve lazy loading.
- Keep animations respectful of `prefers-reduced-motion`.
- Do not cache authenticated API responses or payment endpoints in the service worker.
- Keep the static app shell small and version the cache whenever shell assets change.
- Measure real interaction latency and memory use on low-end Android devices before release.
