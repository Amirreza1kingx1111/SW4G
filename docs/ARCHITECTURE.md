# Architecture and branch boundaries

This document distinguishes the code currently present on the default branch from the separate Cloudflare integration work. It is not a claim that the full system has been integrated or deployed.

## Default branch: main

The default `main` branch contains the browser-facing storefront in `public/`, including `public/index.html`. The interface is Persian-first, uses right-to-left layout, and includes catalog, order-entry, support, Telegram, and PWA-oriented UI elements.

At the current revision, the following backend implementation files are **not present on main**:
- `package.json`
- `src/index.js`
- `wrangler.jsonc`
- `wrangler.staging.jsonc`
- `migrations-cloudflare/`
- Cloudflare validation and deployment workflows

Do not run Worker setup or deployment commands from a checkout of `main` and expect them to work.

## Cloudflare staging integration branch

The separate `cloudflare-staging-integration` branch contains the Cloudflare Worker and migration workspace:
- `src/index.js`: Worker request handler and API routes.
- `src/anime-combat.js` and `src/anime-group-arena.js`: game/arena logic.
- `public/`: storefront and additional web interfaces.
- `migrations-cloudflare/`: ordered D1 schema migrations.
- `wrangler.staging.jsonc`: isolated staging Worker and D1 configuration.
- `wrangler.bot.jsonc`: separate bot configuration.
- `scripts/`: contract and migration validation.
- `tests/`: Node test suite.
- `.github/workflows/`: validation and manually triggered staging workflows.

Consult [CLOUDFLARE-MIGRATION.md](../blob/cloudflare-staging-integration/CLOUDFLARE-MIGRATION.md) and [staging release gates](../blob/cloudflare-staging-integration/docs/operations/staging-release-gates.md) on that branch before any staging operation.

## Integration status

The branches are currently diverged: `cloudflare-staging-integration` is **129 commits ahead and 17 commits behind** `main` (comparison checked 2026-12-30). This is not a safe basis for an unreviewed bulk merge.

The open pull requests must be reviewed individually. Merged PRs into the staging branch do not imply that their changes are present in `main`.

The push-triggered `SW4G contract checks` and `SW4G staging validation` workflows completed successfully for commit `fda20a7ddb26700bec275f7b87c1527b4954531e`. These automated results do not prove that remote resources were changed or that production deployment is ready.

## Data and deployment boundaries

The staging configuration identifies a separate Cloudflare D1 database and Worker. Do not mix the staging D1 migration history with any existing production database or legacy PostgreSQL system. Verify the target account, resource IDs, secrets, and environment before running any remote command.

No production deployment or production migration is authorized by this document.

## Security and operations

- Validate Telegram Web App authentication data server-side.
- Enforce authorization on every privileged operation.
- Verify payment callbacks and order state transitions server-side.
- Keep secrets out of source control and logs.
- Use additive, ordered migrations.
- Back up data and test restoration before migration.
- Keep staging and production credentials and resources separate.
- Require passing tests and explicit review before integration or release.

Update this document only when the corresponding code, tests, and environment have been verified.
