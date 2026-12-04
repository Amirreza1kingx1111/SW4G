# SW4G Staging Release Gates

**Last checked:** 2026-12-04  
**Working branch:** `cloudflare-staging-integration`  
**Primary review PR:** [#2](https://github.com/Amirreza1kingx1111/SW4G/pull/2) (Draft, unmerged)

## Verified Cloudflare state

### Account and Workers

- The connected Cloudflare account is `253c4707779f11f60ae6f71160c116fc`.
- The Workers inventory currently lists only the production script `sw4g`; `sw4g-staging` is not deployed.
- The production `sw4g` script is listed with static assets, no Worker modules, and no bindings. Its settings endpoint reports an empty bindings array.
- Production Worker logs are enabled; traces are disabled.
- Do not infer that the staging Worker is deployed from the existence of its Wrangler configuration.

### D1 databases

- Staging database: `sw4g-staging`, ID `e7782f8b-fd69-42b3-adc5-dd555a89c50f`.
- Production database: `sw4g-production`, ID `a4d35ae9-8b74-4f3e-8536-9d31ab7f3141`.
- The D1 list endpoint reports `num_tables: 0`, but this field is deprecated and inaccurate; do not use it as the schema source of truth.
- A read-only SQL query against staging now succeeds. It confirms the nine application tables from migrations 0001 and 0002: `products`, `orders`, `support_tickets`, `ticket_messages`, `daily_claims`, `telegram_updates`, `order_events`, `admin_audit_logs`, and `product_price_history`, plus `_cf_KV`, `sqlite_sequence`, indexes, and the product-price-history trigger.
- The staging database does **not** contain a `d1_migrations` table. This is the current migration-ledger blocker: the schema exists, but Wrangler cannot safely infer which checked-in migrations were applied.
- Sampled staging business tables (`products`, `orders`, `daily_claims`, `telegram_updates`, and `support_tickets`) currently contain zero rows.
- A read-only SQL query against production confirms that its only table is `_cf_KV`; no application tables or migration ledger are present there.
- A previous `PRAGMA integrity_check` attempt was rejected with `SQLITE_AUTH`. Database integrity is therefore not claimed as verified.

### Migration and deployment policy

Do not:
- apply remote migrations to either database,
- create a replacement database to work around metadata inconsistencies,
- delete or rename either database,
- deploy or overwrite the production Worker,
- change the live Telegram webhook.

First create and review a non-destructive baseline plan for the existing staging schema and missing migration ledger. Verify the baseline against the checked-in SQL before any remote migration.

## GitHub state

- `main` is the default branch.
- `cloudflare-staging-integration` contains the isolated Worker, D1 configuration, current arcade, and local validation workflow.
- PR #1 (Cloudflare migration CI), PR #2 (staging integration), and PR #3 (manual staging workflow publication) were all open Draft PRs at the time of this check.
- PR #2's staging verifier was reconciled with the main-branch verifier in commit `e1d84d54cbbd247c1ef988f6c4dff3cbee8b9959`. The two files now match, removing the known one-line verifier divergence.
- GitHub Actions run `47293539278` was in progress immediately after that commit; its final result must be checked before treating the change as validated.
- Cloudflare's direct Worker Builds repository integration was previously disconnected as a safeguard. GitHub Actions remains the intended controlled staging path.
- PR #3's deployment workflow is manual and requires explicit backup and staging-deploy confirmations plus the protected staging environment secrets. Do not run it until the migration ledger and backup gates are resolved.

## Current application capability

### Implemented in the staging branch

- Existing storefront and PWA assets are preserved.
- Telegram Mini App `initData` signature verification is implemented in the Worker source.
- Telegram Bot API webhook code supports store-oriented commands and Stars invoice/pre-checkout/successful-payment handling.
- Arcade games: 2048, memory matching, reaction timer, challenge wheel, and a local four-player Seven Khabith practice game against three basic bots.
- The pure card helper module and nine basic card-engine tests exist.
- The current wheel chooses a free activity challenge. It does not award tokens or use a server-side reward ledger.

### Not implemented yet

- Token wallet, immutable token ledger, token-pack fulfillment, and server-verified game rewards.
- A token-reward wheel with server-side selection and daily-spin enforcement.
- Premium game entitlements linked to Stars payments.
- Hokm, Rummy, Trap Chess, and the full set of original SW4G games.
- Online rooms, invite codes, random matchmaking, authoritative multiplayer state, and live leaderboards.
- XP + ELO + exclusive-rank progression.
- Game-specific owner controls and the private Heartbreak Zone workflow.
- A game-first cartoon visual system. Current arcade styling is dark and mostly CSS-based, not the requested high-detail cartoon art direction.

The existing production Worker is not the active game API backend: its settings show no D1 binding and no Worker modules. The current main-branch API files still use the original Hatchable runtime. The Cloudflare Worker source on the staging branch has not been deployed.

## Telegram and Telepath

- The SW4G bot is identified in the connected Telegram archive as `@LilSW4G_Bot`.
- Telepath archive access is available for read-only conversation context.
- Telepath's archive connection is separate from the game's runtime Telegram Bot API integration. It does not itself configure a bot webhook or host the Mini App.
- The staging Worker webhook must use a dedicated Bot API token and webhook secret stored as Cloudflare secrets. Never commit or paste either secret into source code or chat.
- The live bot webhook must remain unchanged until staging acceptance is complete.

## Game-economy and safety rules

- Game tokens are internal, non-transferable, non-withdrawable points. They are not cash or a wager.
- Stars may unlock clearly described premium games, cosmetic content, or fixed token bundles. No paid entry, wagering, paid spins, paid random rewards, or cash prizes.
- Token rewards for game outcomes must be calculated or verified by trusted server logic, never accepted from a client-submitted score.
- Do not promise zero operating cost or guaranteed revenue. Check current provider quotas and fees before launch.
- Real payment and account configuration requires parent/guardian supervision.

## Required gates before staging deployment

- [ ] Reconcile the existing staging schema with migrations 0001 and 0002.
- [ ] Create and verify a safe migration-ledger baseline; do not re-run migrations blindly.
- [ ] Confirm a restorable staging backup.
- [ ] Build and test the game schema and server-side token ledger locally first.
- [ ] Implement server-authoritative wheel rewards and game-result validation.
- [ ] Complete Telegram bot menu, Mini App URL, webhook-secret, and Stars entitlement tests using staging-only credentials.
- [ ] Configure Cloudflare Access for owner/admin routes and verify the allowed identity.
- [ ] Confirm protected GitHub staging secrets are present without exposing their values.
- [ ] Run unit tests, contract tests, local D1 migrations, and Wrangler dry-run.
- [ ] Complete browser QA for touch, keyboard, reduced motion, and low-end Android performance.
- [ ] Obtain explicit approval before a staging deployment.
- [ ] Keep production separate; production migration, webhook cutover, and deployment each require separate review and explicit approval.
