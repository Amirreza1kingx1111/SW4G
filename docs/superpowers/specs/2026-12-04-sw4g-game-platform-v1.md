# SW4G Card Gaming Platform v1

**Date:** 2026-12-04  
**Status:** Product direction confirmed; implementation is incremental and staging-only.

## Product identity

SW4G is a Telegram-first card gaming platform combining classic card games and original SW4G games. Its art direction is high-detail cartoon / stylized 2.5D, not photorealistic. Assets should be high-resolution, while rendering quality adapts to device capability.

Visual identity:
- Dark arcade atmosphere with black, burnt orange, white, and chrome/silver accents.
- Cartoon characters, expressive card faces, playful 3D-style card surfaces, readable game boards, polished transitions and sound.
- Persian RTL first; English localization remains supported.
- Low-effects mode and reduced-motion support are required for older Android devices.

## Product areas

1. **Classic Arena:** Seven Khabith, Hokm, Rummy, and additional classic titles after their rules are specified and tested.
2. **SW4G Originals:** original card games and strategy titles, including the planned Trap Chess and original shedding/card-combo games.
3. **Arcade:** existing 2048, memory, reaction, and challenge-wheel mini-games.
4. **Lucky Wheel:** retain the existing wheel UI and evolve it into a free, server-authoritative reward wheel with a daily eligibility rule.
5. **Player Profile:** token balance, XP, ELO, exclusive rank, match history, and achievements.
6. **Online Rooms:** invite-code rooms, private rooms, random matchmaking, and live matches after server-authoritative state is implemented.
7. **Owner Console:** protected owner-only controls for games, users, scores, ranks, rewards, and moderation, with audit logging.
8. **Heartbreak Zone:** private submissions and owner-scored challenges, with strict access controls and data minimization.

## Token economy

- Tokens are internal game points only: non-transferable, non-withdrawable, and not redeemable for cash.
- Players can earn fixed token rewards from verified game activity, daily activities, and eligible free wheel spins.
- Every balance change must create an append-only ledger record with a unique idempotency reference.
- The server is the authority for reward eligibility, wheel selection, and balance updates.
- The client must never submit a claimed token balance or self-awarded score.
- Stars may purchase fixed token bundles, clearly described premium game access, or cosmetic digital goods. A purchase must grant exactly the advertised item/amount.
- Stars must never purchase a wheel spin, random reward chance, paid match entry, wager, or competitive advantage.
- No cash-out, peer-to-peer token transfers, or prize pools.

## Game access and payment

- Telegram Stars currency is `XTR`.
- Invoice payloads must be unique and tied to the Telegram user, exact price, product, and purchase reference.
- Validate `pre_checkout_query` server-side.
- Process `successful_payment` idempotently and grant one entitlement or one fixed token bundle.
- Record payment and fulfillment events; handle duplicate Telegram updates safely.
- Keep game results and token rewards independent from Stars purchases.
- Do not activate production payments or change the live bot webhook during staging work.

## Technical architecture

- **Client:** existing static PWA / Telegram Mini App, vanilla JavaScript modules, accessible responsive UI, CSS/SVG/canvas cartoon rendering with adaptive effects.
- **Worker API:** Cloudflare Worker; validates Telegram Mini App `initData`, authenticates users, authorizes game actions, verifies payment events, and controls token ledger writes.
- **D1:** profiles, wallet balances, immutable ledger, game catalog, entitlements, sessions, rooms, results, wheel history, and audit records.
- **Durable Objects:** authoritative per-room game state and real-time WebSocket coordination when multiplayer is implemented.
- **Telegram Bot API:** bot menu, Mini App launch, commands, invoices, pre-checkout, payment updates, and user notifications.
- **Telepath:** optional connected Telegram archive/context tool for the assistant; it is not the game's runtime webhook or Bot API backend.
- **GitHub Actions:** tests, local D1 migrations, Worker dry-run, and protected manual staging deployment.

## Game integrity

- Card shuffles and game decisions that affect rewards must be generated and validated server-side with cryptographically secure randomness.
- A client-rendered local game may keep cosmetic personal records, but cannot mint tokens from a client-reported score.
- Every online move must be validated against the authoritative room state, current player, legal action set, and turn order.
- Use deterministic rules modules and versioned rulesets so historical match results remain interpretable.
- Protect against duplicate requests, replayed updates, room-code guessing, and unauthorized owner actions.

## Progression

- XP represents participation/progression.
- ELO represents competitive rating and must update only from validated competitive matches.
- Exclusive ranks combine defined XP/ELO thresholds and owner-awarded status, with audit logs for manual adjustments.
- Leaderboards must be derived from server records, not localStorage.

## Phased delivery

1. Reconcile staging D1 schema and migration ledger; preserve production.
2. Add game profiles, token ledger, wheel history, game catalog, and entitlement schema.
3. Implement secure wallet, daily rewards, and free wheel endpoints.
4. Connect fixed Stars purchases to token bundles and premium game entitlements.
5. Upgrade the arcade UI to cartoon 2.5D art direction while preserving a low-end rendering mode.
6. Complete classic games and original SW4G titles with unit-tested rule engines.
7. Add authoritative rooms and matchmaking using Durable Objects.
8. Complete rankings, owner console, audit controls, and Heartbreak Zone.
9. Run staging acceptance and obtain explicit approval before any deployment or production cutover.

## Current verified baseline

The staging branch currently contains 2048, memory matching, reaction timer, a free challenge wheel, and a local Seven Khabith practice game against three basic bots. It has a small card helper module and nine basic tests. It does not yet contain a token wallet, game-specific D1 schema, premium game entitlements, online matchmaking, server leaderboards, or a token-reward wheel.
