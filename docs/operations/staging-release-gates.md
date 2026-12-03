# SW4G Staging Release Gates

**Last checked:** 2026-12-03  
**Branch:** `cloudflare-staging-integration`  
**PR:** [#2](https://github.com/Amirreza1kingx1111/SW4G/pull/2) (Draft, unmerged)

## Current state

- The deployed production Worker script and production database were not changed. The Cloudflare Worker Builds repository integration was disconnected as a safeguard; future deployments use the protected GitHub Actions workflow.
- The Cloudflare Worker Builds repository connection for this repository was disconnected. Its Worker build configuration is absent and its trigger list is empty.
- The deployed Worker script `sw4g` was separately listed after disconnecting the build integration and still exists. The script itself was not deleted or replaced.
- GitHub Actions remains connected through its own protected workflow credentials; only the Cloudflare Worker Builds integration was disconnected.
- GitHub Actions is the only intended staging validation/deployment path. The deployment workflow remains manual.
- Arcade includes four existing mini-games and a new local four-player Seven Khabith practice game against three basic bots.
- Card-game rules live in `public/card-engine.js`; browser UI lives in `public/card-games.js`.
- Card-game records are local/cosmetic. There is no online matchmaking, server leaderboard, or paid gameplay.
- No payment or Telegram webhook configuration was changed.

## Verified CI

The latest staging validation completed successfully:
- JavaScript syntax checks: passed.
- Card-engine tests: 9 passed.
- Storefront/PWA/API/staging contract checks: passed.
- Disposable local D1 migrations: passed.
- Wrangler Worker dry-run bundle: passed; no deployment occurred.

The pull-request contract workflow also completed successfully for the current branch head.

## D1 blocker

Cloudflare's D1 list endpoint returns a database named `sw4g-staging` with ID `e7782f8b-fd69-42b3-adac-dd555a89c50f`, but reports `num_tables: 0`. The database detail and SQL query endpoints both return HTTP 404 / error 7404 for that same ID.

This is an inconsistent provider/API state. Do not:
- run remote migrations,
- create a second database under an assumed identity,
- delete the listed database,
- or deploy the Worker.

First restore reliable D1 read/query access and confirm the database identity. Then inspect the schema and migration history before deciding whether to baseline or apply migrations.

## Release checklist

- [ ] D1 detail and query endpoints both work for the configured staging database.
- [ ] The staging schema matches the checked-in migrations.
- [ ] Wrangler's remote migration ledger is reconciled without duplicate application.
- [ ] Cloudflare Access protects the admin route and the allowed admin identity is verified.
- [ ] GitHub Actions staging secrets are present in the protected `staging` environment.
- [ ] Manual staging deployment is explicitly approved and verified.
- [ ] Browser QA covers mobile touch, desktop keyboard, reduced motion, and low-end performance.
- [ ] Payment flows are verified against official provider documentation and tested only with safe test products.
- [ ] Production release is reviewed and explicitly approved separately.

## Monetization boundaries

- Keep all games free to enter.
- Never sell entries, chances, wager tokens, or cash-convertible game points.
- If Telegram Stars are used, limit them to clearly described genuine digital goods or cosmetic items, never game outcomes or random rewards.
- No income is guaranteed. Provider free tiers have quotas, and payment processing may have fees.
- Real payment and account configuration must be supervised by the user's parent/guardian.
