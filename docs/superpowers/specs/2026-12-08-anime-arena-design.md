# SW4G ANIME ARENA — Design
Date: 2026-12-08
Status: Approved by the user's explicit instruction to proceed without further design questions.

## Intent
Replace the scattered mini-game arcade surface with one flagship tactical, turn-based anime RPG. Deliver a visually rich, readable, mobile-first experience with meaningful team composition and server-authoritative combat. The game should feel like a polished anime strategy title while retaining SW4G's black, charcoal, silver and restrained orange identity.

## Goals
- Make ANIME ARENA the only prominent game experience; remove links and UI for 2048, Memory Matrix, Reaction Rush, Seven Khabees and unrelated arcade mini-games.
- Build tactical turn-based encounters with speed order, action points/energy, roles, elemental/status interactions, guard, skills, cooldowns, target selection and boss phases.
- Use original characters, names, lore, silhouettes and art direction. Do not ship copyrighted anime characters or unlicensed artwork.
- Keep combat resolution authoritative on the Worker and deterministic for a stored battle seed.
- Build a playable single-player PvE vertical slice before expanding multiplayer.
- Keep the experience usable on low-end Android with quality tiers, reduced motion and lightweight 2D effects.
- Separate game identity/auth from Telegram so the web game can eventually work without Telegram.

## Non-goals for the first playable slice
- AAA-scale 3D environments or cinematic video assets.
- Real-time PvP, matchmaking, guild wars or live co-op.
- Paid random rewards, paid summons, gambling mechanics or pay-to-win.
- Immediate deletion of legacy database tables or unrelated API contracts.

## Existing state and constraints
- Work starts from `cloudflare-staging-integration`, not production.
- Existing `src/anime-combat.js` has basic stat and single-turn damage functions.
- Existing `src/anime-group-arena.js` resolves simultaneous group actions; this is not yet a full PvE tactical battle engine.
- Existing Anime Arena UI is a collection/summon page and depends on Telegram Mini App initData.
- Existing catalog migration seeds recognizable copyrighted characters; those entries must be retired from the new active roster and replaced with original SW4G characters. Keep historical rows/data intact.
- `public/arcade.html` and `public/arcade.js` contain mini-games, wheel, and Telegram-linked premium surfaces. Hide/remove the game UI surface carefully; preserve unrelated APIs and database data until dependency review.
- Staging Worker uses Cloudflare Workers + D1 and static assets. Avoid modifying production branch, production Worker, or production D1.
- No current evidence that an independent user-auth system exists. The first prototype may use a clearly labeled local guest profile for UI-only play, but server persistence must not trust client identity. Independent account auth is a separate prerequisite for persistent online accounts.

## Approaches considered
1. Full 3D real-time action combat: rejected for this phase because it conflicts with the user's selected turn-based strategy style and is costly for low-end Android.
2. Keep current Telegram Mini App collection/round system and only reskin it: rejected because it does not deliver tactical PvE depth or independent web access.
3. Server-authoritative turn-based tactical RPG with rich 2D/canvas presentation: selected. It reuses the current Worker/D1 architecture, supports deep strategy, is testable and performs better on older phones.

## Selected gameplay design
- Player squad: 3 active units with distinct roles (Vanguard, Controller, Support, Striker).
- Turn order: computed from speed plus controlled modifiers; displayed as a timeline.
- Per-unit turn: choose move/skill, target, and optional stance; validate costs, cooldowns, status effects and target legality server-side.
- Tactical layer: formation lanes (front/mid/back), armor/shield, elemental affinity, stagger, buffs/debuffs and combo tags.
- Boss encounters: multiple phases with telegraphed next actions and changing vulnerabilities.
- Progression: XP and fixed, transparent unlocks; no paid random drops.
- Initial content: 6 original heroes, 3 enemy archetypes, 1 multi-phase boss, 1 compact chapter.
- Battle log: structured events replayed by client; server output is source of truth.

## Visual design
- Dark graphite UI, restrained SW4G orange, silver accents, high-contrast typography and Persian RTL first.
- Character art slots support original/licensed assets only; use custom silhouettes/illustrations until approved art exists.
- Combat presentation uses layered backgrounds, portrait panels, skill glyphs, impact frames, particles, screen shake with accessibility toggle, and clear damage/status feedback.
- Three quality tiers: Low (reduced particles, static backdrop, capped animation), Balanced, High (extra particles and layered effects). Respect prefers-reduced-motion.

## Architecture
- Worker owns battle creation, action validation, deterministic resolution, rewards and progression.
- D1 stores original character definitions, player squads, battle state, turn actions, battle event log and progression. Migrations are additive.
- Client is a presentation layer; never grants rewards or determines authoritative damage.
- Telegram identity is not used as the long-term identity model. Do not claim independent authentication until a secure account system is implemented and tested.
- First milestone may ship a local, non-persistent guest battle sandbox while account/auth work is scoped separately.

## Acceptance criteria for first playable milestone
- A user can open ANIME ARENA, choose a three-unit squad, start a PvE encounter, select valid actions/targets, see deterministic turn order and event animations, defeat enemies, and receive a fixed XP reward.
- Invalid targets, insufficient energy, unavailable cooldowns, duplicate submissions and stale turn requests are rejected by the server.
- Boss phase transition is represented in state and covered by tests.
- All active roster records are original SW4G IP; no unlicensed copyrighted character entries are presented as playable content.
- Legacy mini-game UI is absent from the primary experience; unrelated backend routes/data remain untouched until reviewed.
- Tests and type/syntax checks pass, and staging deploy is separately verified before any public claim.

## Implementation stack revision — 2026-12-08
This section supersedes the earlier generic architecture where it conflicts.

- Frontend: Next.js 16.5.1 App Router, React 19.3.1, TypeScript.
- Battle presentation: Phaser 3.90, using WebGL when available and Canvas fallback; low/balanced/high quality tiers.
- Hosting: separate Cloudflare Pages project `sw4g-anime-arena-stage`, isolated from the existing `sw4g-store` storefront. It tracks only the `anime-arena-rebuild` preview branch; production deployments are disabled.
- Pages Functions: `functions/api/health.js` and `functions/api/catalog.js` are the first backend endpoints.
- Persistence: dedicated D1 database `sw4g-anime-arena-stage`; eight `arena_*` tables and ten original character records have been created. D1 is bound only to the Pages preview environment.
- Static export: the current Next.js app is configured with `output: "export"` and Pages output directory `out`. Server-side Next.js features are not used in this first stage.
- Planned storage: R2 for art/audio bundles only when assets exist. Durable Objects are reserved for coordinated multiplayer rooms later, not used for the single-player prototype.
- Unity Essentials is an agent workflow plugin, not a Unity runtime or browser renderer. This repository is not a Unity project and no Unity Editor project is connected here. Unity 6 scenes/VFX can be developed separately only when a real Unity project workspace is available.

The current playable front-end is a local prototype: the browser currently resolves combat locally. The D1 catalog and Pages API are established, but player sessions, server-authoritative battle resolution, progression persistence, and multiplayer are not yet implemented. Do not describe them as live.
