# SW4G Multiplayer Rooms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver private four-player online Seven Khabith rooms with invite codes, server-authoritative turns, and reconnect-safe real-time updates.

**Architecture:** One SQLite-backed Durable Object per room coordinates membership and match state. The Worker verifies Telegram Mini App identity and routes room operations; hibernatable WebSockets carry personalized player views. D1 stores searchable room metadata and durable match history.

**Tech Stack:** Cloudflare Workers, SQLite-backed Durable Objects, D1, WebSocket Hibernation API, JavaScript ES modules, Wrangler, Node test suite, Cloudflare Vitest integration for DO runtime tests.

**Spec:** `docs/superpowers/specs/2026-12-04-sw4g-multiplayer-design.md`

## Global Constraints

- Use the existing Cloudflare Worker + D1 architecture; do not replace the production backend.
- Verify Telegram Mini App `initData` at the Worker edge and derive player identity from the signed user.
- One Durable Object instance per room; use deterministic `idFromName(roomCode)`.
- Use SQLite-backed Durable Objects and `new_sqlite_classes` migrations.
- Persist authoritative state before broadcasting or acknowledging a move.
- Use WebSocket Hibernation and `serializeAttachment()` for connection identity.
- Use the existing tested `src/card-game-engine.js`; do not duplicate card rules.
- Keep opponent hands, draw pile, and server-only state private.
- No paid entry, wagering, cash-out, or paid chance mechanics.
- Do not award gameplay tokens until server result verification and owner reward policy are enabled.
- Do not apply remote migrations, create the staging Worker, deploy, or change the live Telegram webhook in this plan.

## Review Focus

- Forged, expired, malformed, or replayed Telegram `initData`: reject before any room operation.
- Duplicate room join or seat race: preserve one player/one seat and return the same result idempotently.
- Replayed, stale-revision, or out-of-turn action: do not mutate state or advance the revision.
- Personalized state serialization: never expose another player's hand or the draw pile.
- Durable Object eviction/reconnect: restore room state and player identity from durable storage/attachments.
- D1 write failure after a DO state transition: reconcile through an idempotent event reference; never invent a second match result.

---

### Task 1: Match history schema

**Files:**
- Create: `migrations-cloudflare/0004_multiplayer_matches.sql`
- Create: `tests/multiplayer-schema.test.js`
- Modify: `docs/operations/staging-release-gates.md`

**Interfaces:**
- D1 stores `game_matches(match_id, room_code, game_code, status, winner_user_id, started_at, completed_at, result_json)`.
- D1 stores `game_match_players(match_id, telegram_user_id, seat, score, xp_delta, elo_before, elo_after, token_delta)`.
- A unique match reference and composite player key prevent duplicate completion/player rows.

- [ ] **Step 1: Write failing schema tests** for the match and player tables, unique room/match references, foreign keys, and no destructive SQL.
- [ ] **Step 2: Run the targeted test** and verify it fails because migration 0004 is absent.
- [ ] **Step 3: Add the additive migration** with indexes for room history, player history, and leaderboard queries.
- [ ] **Step 4: Run targeted and full tests**, then run local D1 migrations 0001-0004 and verify the schema.
- [ ] **Step 5: Commit** the schema and tests.

### Task 2: Durable Object class and isolated storage

**Files:**
- Create: `src/game-room.js`
- Modify: `src/index.js` (static import/export only)
- Modify: `wrangler.staging.jsonc`
- Create: `tests/game-room-core.test.js`

**Interfaces:**
- Export class `GameRoom` extending `DurableObject` from `cloudflare:workers`.
- RPC methods: `createRoom({roomCode, ownerId, gameCode, expiresAt})`, `joinRoom({userId})`, `getSnapshot({userId})`, `applyMove({userId, requestId, expectedRevision, action})`.
- DO SQLite stores one room snapshot and idempotency references. In-memory state is only a reconstructible cache.

- [ ] **Step 1: Write failing core tests** for create, join, full-room rejection, duplicate join, and independent room identities.
- [ ] **Step 2: Verify the tests fail** before implementation.
- [ ] **Step 3: Implement room storage initialization** with `blockConcurrencyWhile()` only for schema setup.
- [ ] **Step 4: Implement RPC methods** with synchronous SQLite reads/writes and idempotent join behavior.
- [ ] **Step 5: Add the DO binding** `GAME_ROOMS` and migration tag `v1` using `new_sqlite_classes: ["GameRoom"]` in the staging Wrangler config.
- [ ] **Step 6: Run unit tests and Wrangler dry-run**, then commit.

### Task 3: Worker room API and Telegram identity

**Files:**
- Modify: `src/index.js`
- Create: `tests/game-room-api.test.js`

**Interfaces:**
- `POST /api/game/rooms/create`: body `{initData, gameCode}`; returns `{roomCode, seat, status}`.
- `POST /api/game/rooms/join`: body `{initData, roomCode}`; returns `{roomCode, seat, status, playerCount}`.
- `POST /api/game/rooms/snapshot`: body `{initData, roomCode}`; returns only the caller's player view.
- `GET /api/game/rooms/connect?roomCode=...`: WebSocket upgrade; Telegram `initData` is sent in a short-lived header or initial authenticated POST, never stored in the URL.
- Worker derives user ID only from verified `initData`; room code is validated and normalized.

- [ ] **Step 1: Write failing route tests** for unauthenticated create/join/snapshot, valid create, duplicate join, and unknown room.
- [ ] **Step 2: Verify the tests fail** before route implementation.
- [ ] **Step 3: Implement Worker routes** using `env.GAME_ROOMS.idFromName(roomCode)` and RPC.
- [ ] **Step 4: Write D1 room metadata** idempotently after successful DO operations.
- [ ] **Step 5: Add per-IP/user rate limits** for room-code lookup and create requests using the existing available platform controls.
- [ ] **Step 6: Run the full test suite and Wrangler dry-run**, then commit.

### Task 4: Authoritative match lifecycle and action validation

**Files:**
- Modify: `src/game-room.js`
- Modify: `src/card-game-engine.js` only if a missing tested rule is discovered
- Create: `tests/game-room-actions.test.js`

**Interfaces:**
- Four unique players start a match using `createMatch(playerIds, secureRandomInt)`.
- `applyMove` checks actor, action shape, expected revision, request ID, legal card, and current turn before calling `applyAction`.
- Successful move writes the new snapshot and request ID atomically before returning the updated revision.
- A duplicate request ID returns the recorded result without applying the move twice.

- [ ] **Step 1: Write failing tests** for legal move, illegal card, wrong player, stale revision, duplicate request ID, and winner detection.
- [ ] **Step 2: Verify failures** are due to missing DO action handling.
- [ ] **Step 3: Implement state transitions** by delegating rules to `src/card-game-engine.js`.
- [ ] **Step 4: Persist before acknowledgment** and verify a failed write cannot broadcast an uncommitted move.
- [ ] **Step 5: Run all tests and commit.**

### Task 5: Hibernatable WebSocket connections

**Files:**
- Modify: `src/game-room.js`
- Modify: `src/index.js`
- Create: `tests/game-room-websocket.test.js`

**Interfaces:**
- DO `fetch(request)` is used only for the WebSocket upgrade.
- Use `ctx.acceptWebSocket(serverSocket)`, `webSocketMessage`, `webSocketClose`, `ctx.getWebSockets()`, and `serializeAttachment({userId})`.
- WebSocket message schema: `{type:"move", requestId, expectedRevision, action}`.
- Broadcast messages are generated with `getPlayerView(state, userId)` for each connection.

- [ ] **Step 1: Write failing tests** for handshake auth, per-player view, move delivery, reconnect, and hidden-hand privacy.
- [ ] **Step 2: Verify tests fail** before implementing the socket handlers.
- [ ] **Step 3: Implement hibernatable sockets** and persist player identity in attachments.
- [ ] **Step 4: Rebuild state from SQLite after simulated eviction** and verify connected players receive the correct view.
- [ ] **Step 5: Run DO runtime tests and commit.**

### Task 6: Room expiry and D1 match completion

**Files:**
- Modify: `src/game-room.js`
- Modify: `src/index.js`
- Modify: `tests/game-room-actions.test.js`
- Modify: `tests/multiplayer-schema.test.js`

**Interfaces:**
- Room creation sets one alarm for the waiting-room expiry.
- `alarm()` expires only rooms that are still waiting and whose expiry timestamp has passed.
- Match completion writes one `game_matches` row and four `game_match_players` rows using a unique `match_id`.
- Match result persistence is idempotent and contains no hidden hands or secret deck state.

- [ ] **Step 1: Write failing tests** for expired room cleanup, active-room non-expiry, and duplicate match finalization.
- [ ] **Step 2: Verify tests fail** before implementation.
- [ ] **Step 3: Implement alarm handling and idempotent D1 result writes.**
- [ ] **Step 4: Run full local migrations and tests; commit.**

### Task 7: Cartoon online lobby and room client

**Files:**
- Modify: `public/arcade.html`
- Modify: `public/arcade.js`
- Modify: `public/arcade.css`
- Create: `tests/arcade-room-contract.test.js`

**Interfaces:**
- Lobby supports create room, enter invite code, show seats, and reconnect.
- Client sends actions only; it renders server-provided state.
- The UI uses the existing cartoon 2.5D visual layer and low-effects fallback.
- No client-side token or XP award code is added.

- [ ] **Step 1: Write failing UI contract tests** for create/join controls, WebSocket action schema, and personalized state rendering.
- [ ] **Step 2: Verify tests fail** before adding the lobby.
- [ ] **Step 3: Implement responsive lobby and room table** with touch-friendly controls.
- [ ] **Step 4: Add connection recovery and clear reconnect states.**
- [ ] **Step 5: Run full tests and browser QA; commit.**

### Task 8: Final review and staging gate

**Files:**
- Modify: `docs/operations/staging-release-gates.md`
- Modify: `docs/superpowers/specs/2026-12-04-sw4g-multiplayer-design.md`

- [ ] **Step 1: Run all unit and DO runtime tests.**
- [ ] **Step 2: Run local D1 migrations, Wrangler types, and Worker dry-run.**
- [ ] **Step 3: Review security, privacy, room limits, WebSocket reconnect, and idempotency.**
- [ ] **Step 4: Confirm no production Worker, production D1, or live Telegram webhook was changed.**
- [ ] **Step 5: Document exact staging secrets and backup gates without exposing secret values.**
- [ ] **Step 6: Request explicit staging deployment approval; do not deploy in this plan.**
