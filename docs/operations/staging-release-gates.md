# SW4G Staging Release Gates

**Last checked:** 2026-12-04  
**Working branch:** `cloudflare-staging-integration`  
**Primary review PR:** [#2](https://github.com/Amirreza1kingx1111/SW4G/pull/2) (Draft, unmerged)

## Verified Cloudflare state

### Account and Workers

- Connected Cloudflare account: `253c4707779f11f60ae6f71160c116fc`.
- Workers inventory lists only production script `sw4g`; `sw4g-staging` is not deployed.
- Production `sw4g` has static assets, no Worker modules, and no bindings. Its settings endpoint reports an empty bindings array.
- Production Worker logs are enabled; traces are disabled.
- The staging Wrangler configuration is not proof of a deployed staging Worker.

### D1 databases

- Staging database: `sw4g-staging`, ID `e7782f8b-fd69-42b3-adc5-dd555a89c50f`.
- Production database: `sw4g-production`, ID `a4d35ae9-8b74-4f3e-8536-9d31ab7f3141`.
- The D1 list endpoint reports `num_tables: 0`, but this deprecated field is inaccurate and must not be used as the schema source of truth.
- Read-only SQL against staging succeeds and confirms nine existing application tables from migrations 0001 and 0002: `products`, `orders`, `support_tickets`, `ticket_messages`, `daily_claims`, `telegram_updates`, `order_events`, `admin_audit_logs`, and `product_price_history`, plus `_cf_KV`, `sqlite_sequence`, indexes, and the price-history trigger.
- Staging does not have a `d1_migrations` table. Existing schema is present, but Wrangler's migration ledger is missing.
- Sampled staging business tables (`products`, `orders`, `daily_claims`, `telegram_updates`, and `support_tickets`) currently contain zero rows.
- Read-only SQL against production confirms that its only table is `_cf_KV`; no application tables or migration ledger are present.
- A previous `PRAGMA integrity_check` attempt was rejected with `SQLITE_AUTH`; database integrity is not claimed as fully verified.

### Migration policy

Migration `0003_game_economy.sql` has been added to the repository and successfully applied to a disposable local D1 database by CI. It has **not** been applied to remote staging or production.

Do not apply remote migrations, create replacement databases, delete or rename databases, or deploy Workers until the existing staging schema and missing migration ledger have a reviewed, non-destructive baseline plan and a restorable backup.

## GitHub and CI state

- `main` is the default branch.
- `cloudflare-staging-integration` contains the isolated Worker source, D1 configuration, arcade, and local validation workflow.
- PR #1 (migration CI), PR #2 (staging integration), and PR #3 (manual staging workflow publication) remain Draft and unmerged.
- PR #2's verifier was reconciled with the main-branch verifier in commit `e1d84d54cbbd247c1ef988f6c4dff3cbee8b9959`.
- The current implementation's staging validation passed in run `47295682322`; the PR contract checks passed in run `47295687228`. These checks validate source, tests, disposable local D1 migrations, and a Worker dry-run. They do not deploy anything.
- Cloudflare's direct Worker Builds repository integration was previously disconnected as a safeguard. GitHub Actions remains the intended controlled staging path.
- PR #3's deployment workflow is manual and requires backup and staging-deploy confirmations plus protected staging environment secrets. Do not execute it until the release gates are resolved.

## Current application capability

### Implemented in staging source

- Existing storefront and PWA assets are preserved.
- Telegram Mini App `initData` signature verification is implemented.
- Telegram Bot API webhook code supports game-first `/start`, `/games`, `/profile`, and `/wheel` commands, plus store/support commands. The Mini App menu points to the arcade in staging source.
- Game profile and wallet bootstrap endpoints exist.
- Daily reward wheel status/spin endpoints exist. The server selects weighted rewards using `crypto.getRandomValues`; the database enforces one spin per user per UTC date; token credit is recorded through the append-only ledger trigger.
- Owner-only API endpoints can configure wheel rewards, game catalog entries, and fixed digital-goods offers, with admin audit records.
- Additive migration 0003 defines profiles, wallets, token ledger, reward configuration, wheel history, game catalog, fixed digital-goods offers, entitlements, sessions, rooms, room players, and private owner-reviewed submissions.
- Arcade UI now loads Telegram WebApp init data, displays token/rank profile fields, uses the Worker for wheel results, lists premium games and fixed token packs, and opens Telegram Stars invoices.
- A cartoon 2.5D CSS layer adds stronger outlines, depth, color, and playful card surfaces while preserving a lightweight browser implementation.
- Existing games remain 2048, memory matching, reaction timer, challenge-wheel predecessor, and local four-player Seven Khabith practice against three basic bots.
- The card helper module and deterministic tests remain in place.

### Not implemented or not activated yet

- Migration 0003 has not been applied to remote staging; remote staging still has only the nine previous application tables.
- Wheel reward configuration has no configured reward rows in remote D1. The owner UI/API is present in staging source, but the wheel remains unavailable until migration 0003 is applied to staging and the owner sets reward values and weights.
- Game-result rewards are not yet granted. Only the wheel currently has a server-side token-award path.
- Stars checkout is wired in staging source for fixed token bundles, premium-game unlocks, and cosmetic goods. It revalidates the product and entitlement before checkout, records payment/delivery events, and uses idempotent fulfillment. No real payment has been tested because the staging Worker is not deployed and the live webhook remains unchanged.
- Game-result rewards are not yet granted. Only the wheel and fixed Stars token-pack fulfillment currently have server-side token-credit paths.
- Hokm, Rummy, Trap Chess, and the complete original SW4G game set are not implemented.
- Online rooms, invite codes, random matchmaking, authoritative multiplayer state, and live leaderboards are not implemented.
- XP/ELO progression and exclusive-rank calculations are not implemented.
- Heartbreak Zone submission and owner-review APIs/UI are not implemented.
- The owner console now has forms for game catalog entries, fixed token/game/cosmetic offers, and wheel reward configuration. It remains protected by Cloudflare Access; the previously requested additional owner username/password layer is still pending.
- The requested full cartoon art asset set and browser/device visual QA are not complete.

The production Worker is not the active game API backend: its settings show no D1 binding and no Worker modules. The main-branch API files still use the original Hatchable runtime. The Cloudflare Worker source on the staging branch has not been deployed.

## Telegram and Telepath

- The SW4G bot is identified in the connected Telegram archive as `@LilSW4G_Bot`.
- Telepath archive access is available for read-only conversation context.
- Telepath's archive connection is separate from the game's runtime Telegram Bot API integration. It does not configure the bot webhook or host the Mini App.
- Staging Bot API integration requires a dedicated token and webhook secret stored as Cloudflare secrets. Never commit or paste either secret into source code or chat.
- The live bot webhook and production menu remain unchanged until staging acceptance and explicit approval.

## Game-economy and safety rules

- Game tokens are internal, non-transferable, non-withdrawable points; they are not cash or a wager.
- Stars may purchase fixed token bundles, clearly described premium game access, or cosmetic digital goods. No paid entry, wagering, paid spins, paid random rewards, or cash prizes.
- Token rewards for game outcomes must be computed or verified by trusted server logic, never accepted from a client-submitted score.
- Do not promise zero operating cost or guaranteed revenue. Check current provider quotas and fees before launch.
- Real payment and account configuration requires parent/guardian supervision.

## Required gates before staging deployment

- [ ] Reconcile the existing staging schema with migrations 0001 and 0002.
- [ ] Create and verify a safe Wrangler migration-ledger baseline; do not re-run migrations blindly.
- [ ] Confirm a restorable staging backup.
- [ ] Apply migration 0003 to a disposable local database and keep CI green.
- [ ] Configure and test staging-only Bot API secrets without exposing their values.
- [ ] Configure wheel reward amounts/weights through the protected owner API after review.
- [ ] Wire fixed Stars token bundles and premium-game entitlements; test duplicate-payment handling.
- [ ] Configure Cloudflare Access and verify the owner/admin identity.
- [ ] Complete server-authoritative game-result validation before granting gameplay tokens.
- [ ] Implement and test online rooms with authoritative state before enabling matchmaking.
- [ ] Complete touch, keyboard, reduced-motion, and low-end Android QA.
- [ ] Obtain explicit approval before a staging deployment.
- [ ] Keep production separate; production migration, webhook cutover, and deployment each require separate review and explicit approval.
