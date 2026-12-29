# SW4G Platform Expansion Design

**Date:** 2026-12-03

## Intent
Evolve SW4G into a polished, Persian-first digital storefront and free-play arcade while protecting the existing production Worker and preserving a low-cost deployment path.

## Goals
- Keep all changes on `cloudflare-staging-integration` until verified and explicitly approved for release.
- Add responsive, accessible, performant free-play card and strategy games.
- Support Persian RTL first, with a clean path to English localization.
- Keep game scores cosmetic and non-transferable.
- Separate game systems from commerce, identity, and payment systems.
- Establish measurable quality gates, safe error handling, and operational visibility.

## Non-goals and anti-goals
- No wagering, paid entry, gambling, poker for money, cash prizes, or chance-based paid rewards.
- No production deployment, live payment activation, Telegram webhook changes, or production database mutation as part of staging work.
- No promise of zero-cost operation or guaranteed income; provider free tiers have limits and payment providers may charge fees.
- No copying proprietary UNO artwork, logos, or branded assets.

## Constraints
- Existing stack: Cloudflare Workers, D1, static assets, vanilla JavaScript, Wrangler.
- Preserve the current production site and existing PR history.
- Current D1 staging API access is inconsistent; no remote migrations/deploy until reconciled.
- User primarily tests on a low-resource Android phone; implement reduced-motion and low-effects modes.
- Any real-money or account/payment activity requires adult/guardian supervision.

## Approaches
1. **One large rewrite:** rejected because it increases regression risk and threatens the existing storefront.
2. **Add all games and commerce in one coupled Worker release:** rejected because it mixes unrelated risk domains and depends on currently inaccessible D1.
3. **Incremental isolated modules on the existing staging branch:** selected. Build pure game engines with deterministic tests, then add UI, then matchmaking and commercial features separately. This keeps production untouched and allows each release gate to be verified.

## Architecture decisions
- Keep game rules in standalone ES modules with no DOM or Cloudflare dependencies.
- Use Node's built-in test runner; do not add paid services or a runtime dependency for the first card-game phase.
- Use original SW4G naming and visual assets for the UNO-like shedding game.
- Local records remain cosmetic until a server-authoritative, anti-cheat design is implemented.
- Real payments remain restricted to genuine digital goods and must not affect game outcomes or access to chance-based rewards.

## Release gates
- Unit tests and static contract checks pass.
- Keyboard, touch, reduced-motion, and low-end rendering checks pass.
- Staging D1 identity, schema, and Wrangler migration ledger are reconciled before remote migration.
- Cloudflare Access is configured and tested before admin exposure.
- A separate explicit approval is required before production release.
