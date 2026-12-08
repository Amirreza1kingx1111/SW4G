# Implementation Plan — SW4G ANIME ARENA
Date: 2026-12-08
Branch: anime-arena-rebuild
Base: cloudflare-staging-integration

## File map
- `src/anime-tactical-combat.js`: pure deterministic turn-based PvE engine.
- `tests/anime-tactical-combat.test.js`: rules, validation, ordering, status and boss-phase tests.
- `migrations-cloudflare/0009_anime_tactical_arena.sql`: additive tables/seeds for original characters, encounters, battle state, event log and progression.
- `public/anime-arena.html`, `public/anime-arena.css`, `public/anime-arena.js`: flagship game shell, squad builder, battle HUD and effects.
- `src/index.js`: staging-only API routes for catalog/encounter/battle/action once independent identity contract is available; do not trust client-supplied player IDs.
- `public/arcade.html`, `public/arcade.js`: remove/hide mini-game navigation and surfaces without deleting unrelated API logic.
- `tests/anime-arena.test.js`, `tests/game-api-contract.test.js`: update product-surface expectations while retaining legacy API safety contracts.
- `docs/superpowers/specs/2026-12-08-anime-arena-design.md`: approved design.
- `docs/superpowers/plans/2026-12-08-anime-arena.md`: this plan.

## Task 1 — Tactical combat engine (TDD)
1. Add tests first for turn-order stability, action validation, energy/cooldown costs, guard/shield mitigation, status durations, lane/target legality, deterministic resolution and boss phase transitions.
2. Run the new test file and confirm expected RED failures.
3. Implement the smallest pure engine in `src/anime-tactical-combat.js`.
4. Re-run focused tests, then the complete Node test suite.

## Task 2 — Additive original-IP data model
1. Write migration contract tests first.
2. Add new original-only catalog, squad, encounter, battle, action/event and progression tables.
3. Seed six original characters, three enemy archetypes, one boss and one encounter.
4. Do not delete or rewrite old rows; mark old copyrighted roster records inactive only through a reviewed additive migration.
5. Verify SQL migration against local D1 and schema assertions.

## Task 3 — Playable tactical UI
1. Replace collection/summon landing with chapter/roster/squad/battle navigation.
2. Build turn timeline, unit cards, target selection, skill tray, status badges, combat log and boss phase banner.
3. Add original CSS/Canvas effects with Low/Balanced/High tiers and reduced-motion fallback.
4. Provide a clearly labeled local sandbox only if secure account identity is not ready; do not persist client-authored rewards.

## Task 4 — Worker API and persistence
1. Define identity contract before persistent battle routes. Never accept a raw user ID as authentication.
2. Add server-authoritative create-battle and submit-action routes, idempotency keys, stale-turn checks and battle-event persistence.
3. Add tests for unauthenticated requests, duplicate requests, stale turns, illegal actions and reward idempotency.
4. Keep Telegram Mini App routes only for backward compatibility until their consumers are reviewed.

## Task 5 — Remove mini-game product surface
1. Replace the arcade page with a direct ANIME ARENA entry or redirect.
2. Remove mini-game cards, dialogs, wheel and paid-game/token UI from the user-facing page.
3. Update product-surface tests.
4. Preserve unrelated API endpoints, migrations, order records and webhook behavior; no destructive cleanup in this milestone.

## Task 6 — Verification and staging
1. Run `npm test`, `npm run typecheck`, `npm run verify`.
2. Apply migrations to local D1 and inspect schema.
3. Review diff for secrets, destructive SQL, Telegram assumptions and copyrighted assets.
4. Deploy only to the staging Worker after explicit pre-deploy verification; never touch production.
5. Confirm the staging URL and smoke-test the playable loop before reporting it as live.

## Review focus
- Determinism and server authority; no client-controlled damage/rewards.
- No paid random mechanics or hidden odds.
- No unlicensed copyrighted anime characters/assets.
- No accidental deletion of existing data, Telegram webhook routes, or production config.
- Accessibility and performance on low-end Android.
- No false claims of multiplayer, independent auth, or deployment.

## Execution status and revised stack — 2026-12-08

### Completed
- Created isolated branch `anime-arena-rebuild`.
- Added Next.js 16.5.1 / React 19.3.1 static-export app under `apps/anime-arena`.
- Added Phaser 3.90 battle stage and a local tactical battle loop.
- Added six original playable hero records and four original enemies/boss records to the dedicated arena data model.
- Added six combat unit tests; they pass in GitHub Actions.
- Fixed TypeScript test import configuration; the Next.js static build passes in GitHub Actions.
- Created Cloudflare Pages project `sw4g-anime-arena-stage` connected to the isolated branch.
- Created dedicated D1 database `sw4g-anime-arena-stage`, applied the initial schema and seeded ten original character records.
- Bound D1 as `ARENA_DB` to Pages preview configuration only.
- Added Pages Functions endpoints for database health and public original-character catalog.

### Current verification state
- GitHub Actions runs for the combat tests and Next.js static build have passed on the latest app code commits.
- Cloudflare Pages preview build/deployment is in progress; do not claim the latest Functions-enabled preview is live until its deploy stage succeeds and the API endpoints are smoke-tested.
- The earlier preview build for commit `20f9bfe6` completed successfully, but it predates the D1 binding and Functions files.

### Next implementation tasks
1. Confirm the latest Pages preview build and verify `/api/health` and `/api/catalog`.
2. Add a privacy-minimal guest session with a server-issued, signed HttpOnly cookie. Do not accept a client-provided player ID as identity.
3. Move combat resolution to a server module/Pages Function; validate action, target, energy, cooldown, turn sequence and idempotency on the server.
4. Persist battle state and event log to D1; make reward application idempotent and fixed.
5. Connect the client catalog and battle screen to the API; retain local sandbox only as an explicit offline demo.
6. Add a second boss phase and status/element/lane tactics with focused tests.
7. Add original character art assets and responsive visual effects; keep low-end mobile settings and reduced-motion support.
8. Only after PvE is stable, evaluate Durable Objects for online room coordination.

### Safety and release constraints
- No licensed anime characters or unlicensed artwork.
- No paid random summons, loot boxes, gambling, or pay-to-win mechanics.
- No Telegram dependency for web sign-in.
- No changes to the main SW4G storefront, production Worker, or old D1 databases.
