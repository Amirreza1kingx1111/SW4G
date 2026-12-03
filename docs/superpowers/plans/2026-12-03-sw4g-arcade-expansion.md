# SW4G Arcade and Platform Expansion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Expand SW4G incrementally with tested free-play card games and a safer path toward a multilingual, commercial-ready platform without touching production.

**Architecture:** Keep game rules in pure ES modules and UI in isolated browser modules. Preserve the existing Cloudflare Worker and static storefront, use local deterministic tests first, and defer server records/matchmaking until staging D1 access is reconciled.

**Tech Stack:** Cloudflare Workers, D1, Wrangler, vanilla JavaScript ES modules, Node.js built-in test runner, CSS.

**Spec:** `docs/superpowers/specs/2026-12-03-sw4g-platform-expansion-design.md`

## Global Constraints
- Production Worker and production database remain untouched.
- No remote D1 migration or deployment while D1 metadata/query access is inconsistent.
- No wagering, paid entry, cash prizes, poker for money, or paid chance mechanics.
- Game scores are cosmetic and non-transferable.
- No proprietary UNO branding or artwork.
- Support Persian RTL, touch, keyboard where applicable, reduced motion, and low-end Android.
- Do not claim zero operating cost or guaranteed income.

## Review Focus
- Empty or malformed hands: game controls must not crash and should show a recoverable state.
- Invalid card selection: state must remain unchanged.
- Last card / game-over transitions: no extra turn or duplicate winner.
- Touch and keyboard input: no double-submit from one action.
- Reduced-motion preference: animations must be suppressed or shortened.

---

### Task 1: Establish deterministic card-rule engine

**Files:**
- Create: `public/card-engine.js`
- Test: `tests/card-engine.test.js`
- Modify: `package.json`

**Interfaces:**
- `createDeck(options?)` returns a standard 52-card deck.
- `canPlayCard(card, topCard, activeSuit)` returns a boolean.
- `getNextPlayer(currentIndex, direction, playerCount)` returns a wrapped player index.

- [ ] Write Node tests for deck uniqueness, valid/invalid plays, and turn wrapping.
- [ ] Run `node --test tests/card-engine.test.js` and confirm the tests fail for missing exports.
- [ ] Implement the pure engine without DOM or network dependencies.
- [ ] Run the focused tests and the full verification suite.
- [ ] Commit the engine independently.

### Task 2: Add isolated card-game entry and accessible UI

**Files:**
- Create: `public/card-games.js`
- Modify: `public/arcade.html`
- Modify: `public/arcade.css`
- Test: `tests/card-games-ui-contract.test.js`

**Interfaces:**
- UI imports the pure engine and exposes an original SW4G card-shedding game with no wagers or paid entry.
- UI must work with touch and keyboard and respect `prefers-reduced-motion`.

- [ ] Write contract tests for script/module loading, accessible controls, and free-play copy.
- [ ] Verify tests fail before implementation.
- [ ] Add a separate card-game dialog and responsive controls.
- [ ] Verify all tests and `npm run typecheck && npm run verify`.

### Task 3: Staging readiness and operational safeguards

**Files:**
- Modify: `scripts/verify-cloudflare-contracts.mjs`
- Modify: `CLOUDFLARE-MIGRATION.md`
- Create: `docs/operations/staging-release-gates.md`

- [ ] Add checks that prevent production/staging Worker-name and D1-ID confusion.
- [ ] Document the current D1 API inconsistency and require explicit reconciliation before remote migrations.
- [ ] Verify GitHub Actions CI and staging dry-run.
- [ ] Do not deploy until D1 and Cloudflare Access gates pass.

### Task 4: Future independent release tracks

- [ ] Add full Hokm rules and bot strategy as a separately tested game module.
- [ ] Add original UNO-like and other shedding games with documented rule variants.
- [ ] Add private multiplayer rooms only after server-authoritative state and abuse controls are reviewed.
- [ ] Add a genuine digital-goods catalog and compliant payment flow, separate from games.
- [ ] Add localization, analytics with privacy minimization, monitoring, and accessibility review.
