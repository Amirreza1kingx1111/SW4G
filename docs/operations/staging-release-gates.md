# SW4G Staging Release Gates

**Last checked:** 2026-12-06  
**Working branch:** `cloudflare-staging-integration`  
**Primary review PR:** [#2](https://github.com/Amirreza1kingx1111/SW4G/pull/2) (Draft, unmerged)

## Verified Cloudflare state

### Account and Workers

- Connected Cloudflare account: `253c4707779f11f60ae6f71160c116fc`.
- Workers inventory contains `sw4g` (static site) and `sw4g-bot` (the live Telegram bot Worker). The repository's `sw4g-staging` Worker is not deployed.
- `sw4g` has no Worker modules or bindings. `sw4g-bot` has a D1 binding named `DB` to `sw4g-staging`, plus `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET` secret bindings.
- The live `sw4g-bot` source is still the minimal `0.1.1` handler: `/start`, `/help`, `/profile`, and `/daily`; `/summon` explicitly reports that the character collection is not enabled. It does not contain the new Arena/RPG implementation.
- `sw4g-bot` currently has no `APP_URL` variable or cron trigger configured. Its webhook route in the live script is `/telegram/webhook`.
- Do not infer the Telegram username from the presence of a token secret. The bot identity and current webhook URL still require a secure Bot API `getMe` / `getWebhookInfo` check.

### D1 databases

- Staging database: `sw4g-staging`, ID `e7782f8b-fd69-42b3-adc5-dd555a89c50f`.
- Production database: `sw4g-production`, ID `a4d35ae9-8b74-4f3e-8536-9d31ab7f3141`.
- The D1 list endpoint reports `num_tables: 0`, but this deprecated field is inaccurate and must not be used as the schema source of truth.
- Read-only SQL against staging confirms the nine expected store/operations tables plus five legacy game tables: `players`, `token_ledger`, `characters`, `player_characters`, and `gacha_pulls`. The legacy `token_ledger` uses `entry_id`, `telegram_id`, `delta`, and `reason`, which conflicts with the newer game-economy ledger schema if both use the same table name.
- Staging does not have a `d1_migrations` table. Existing schema is present, but Wrangler's migration ledger is missing.
- Sampled staging business tables (`products`, `orders`, `daily_claims`, `telegram_updates`, and `support_tickets`) currently contain zero rows.
- Read-only SQL against production confirms that its only table is `_cf_KV`; no application tables or migration ledger are present.
- A previous `PRAGMA integrity_check` attempt was rejected with `SQLITE_AUTH`; database integrity is not claimed as fully verified.
- A fresh D1 export completed on 2026-12-06 at bookmark `00000015-00000000-00005139-9ccf74daadc109cdc2249528f88c1371`. The export artifact was generated successfully, but its SQL file has not been downloaded and restore-tested; treat it as an unverified backup, not a proven recovery point.

### Migration policy

Migration `0003_game_economy.sql` has been changed on the compatibility branch to use `game_token_ledger`, preserving the legacy `token_ledger` table for the currently deployed bot. It has **not** been applied to remote staging or production. The staging D1 migration ledger is still missing.

Migrations 0001 and 0002 use `IF NOT EXISTS` for their existing tables, indexes, and trigger, so they can be replayed by Wrangler to create its missing migration ledger without replacing existing objects. Migrations 0003 onward must still be validated on a disposable database first. Do not apply remote migrations or deploy Workers until the exported SQL has been downloaded and successfully restored into a disposable database. The legacy webhook route is accepted by the new source, but this compatibility change is not deployed.

## GitHub and CI state

- `main` is the default branch.
- `cloudflare-staging-integration` contains the isolated Worker source, D1 configuration, arcade, and local validation workflow.
- PR #5 was merged into `cloudflare-staging-integration` at `03b6c9408c8a34216728fea5b47340fb8208e0d6`; its staging validation passed in run `47642163501`.
- PR #6 (`fix/legacy-token-ledger-compat`) was merged into this branch as commit `25cf4b3d2a66a004efeaf61b17299164812fad53` after PR validation run `47643867205` passed. The merged change isolates `game_token_ledger`, preserves both webhook paths, adds a legacy-schema migration fixture, and provides `wrangler.bot.jsonc` for the existing `sw4g-bot` target.
- PR #1, #2, and #3 remain separate historical drafts.
- PR validation run `47643867205` passed syntax, deterministic game tests, contract checks, legacy fixture seeding, all migrations, preservation verification, and both Worker dry-runs. The post-merge push validation is tracked separately.
- CI checks do not deploy the bot. The new `.github/workflows/deploy-bot.yml` is a guarded manual rollout workflow; it requires explicit confirmations for a restore-tested backup, verified `getMe` identity, the existing `getWebhookInfo` route, and deployment to only `sw4g-bot` / `sw4g-staging`. It re-runs local validation, applies remote migrations, deploys the bot config, and checks `/api/telegram/health`. It does not call `setWebhook`.
- Post-merge validation run `47644310010` passed, including all eight migrations against the legacy-schema fixture and both Worker dry-runs. The manual rollout has not been run.

## Current application capability

### Implemented in staging source

- Existing storefront and PWA assets are preserved.
- Telegram Mini App `initData` signature verification and Telegram Bot API webhook handling are implemented in staging source.
- The staging source includes Telegram-native group Anime Arena lobbies for up to eight players, hidden per-round action selection, speed-ordered server resolution, attack/special/guard actions, timeout handling, and group-message board refreshes.
- One-to-one anime duels, group-scoped clans, 24-hour clan-war records, and owner-only Persian/English group language selection are implemented in source.
- RPG source includes character collection, daily summon limits, character progression up to level 100, upgrade currency, and rare/epic/legendary/mythic techniques.
- The arcade/store source includes server-verified Mini App identity, game profile and wallet endpoints, a daily reward wheel, fixed Stars checkout, and owner-protected configuration APIs.
- Deterministic unit tests cover combat resolution, group arena constraints, progression schema, clan-war constraints, and API contracts.
- The existing browser arcade contains 2048, memory matching, reaction timer, and local card-game practice; it is not the same thing as global online card matchmaking.

### Not implemented or not activated yet

- Migrations 0003 through 0008 have not been applied to remote staging. The existing remote D1 has the legacy schema and no `d1_migrations` ledger.
- The new game economy migration now uses `game_token_ledger`; the old `token_ledger` remains reserved for the currently deployed legacy bot until a controlled cutover.
- The wheel has no configured reward rows in remote D1. It will remain unavailable until migrations are safely applied and an owner configures reward values and weights.
- The eight-player Anime Arena and RPG features exist in source but are not active in Telegram because `sw4g-bot` still runs the minimal `0.1.1` handler.
- Character artwork is still placeholder catalog data; the requested complete, visually unique licensed art collection is not finished.
- The full classic card-game set, global card matchmaking, leaderboards, and complete game-result token economy are not finished.
- Stars checkout is wired in source for fixed token bundles, premium-game unlocks, and cosmetics, but no real payment has been tested. Paid random rewards, paid spins, wagering, and cash prizes are not part of the design.
- Cloudflare Access admin protection exists in source; the additional owner username/password layer and end-to-end owner setup remain pending.
- Touch, low-end Android, and full visual QA are not complete.

`sw4g-bot` is the currently deployed Telegram bot Worker and still contains the minimal handler. `sw4g` is the static site Worker. The new `wrangler.bot.jsonc` points at the existing bot and staging D1, but has not been deployed.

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

- [x] Reconcile the existing staging schema with migrations 0001 and 0002 using read-only SQL.
- [ ] Download the completed export and restore it into a disposable database to prove recoverability.
- [ ] Run migrations 0001-0008 against a disposable D1 database; verify the new `game_token_ledger` does not collide with legacy tables.
- [ ] Obtain a green CI run for PR #6 before merging.
- [ ] Verify `getMe` and `getWebhookInfo` securely so the existing token is confirmed to belong to `@AnimeSW4G_bot` and the current webhook URL is known.
- [ ] Confirm `wrangler.bot.jsonc` preserves the two existing secret bindings when preparing the bot deployment.
- [ ] Configure the bot `APP_URL` and one-minute expiry cron from `wrangler.bot.jsonc`.
- [ ] Apply the reviewed migrations to staging and verify every new table, index, and trigger.
- [ ] Configure wheel reward amounts/weights through the protected owner API after review.
- [ ] Test fixed Stars fulfillment and duplicate-payment idempotency in a controlled test environment; real payment configuration requires parent/guardian supervision.
- [ ] Run end-to-end Telegram tests for summon, progression, group language, 1v1 duel, eight-player Arena, round timeout, and 24-hour clan war.
- [ ] Complete artwork, duplicate-art prevention, touch, low-end Android, and visual QA.
- [ ] Obtain explicit approval before deploying the new source to `sw4g-bot`; preserve the existing webhook path during cutover.
- [ ] Keep production separate; production migration and deployment each require separate review and explicit approval.
