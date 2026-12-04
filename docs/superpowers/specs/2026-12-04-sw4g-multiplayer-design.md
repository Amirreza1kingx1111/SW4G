# SW4G Multiplayer Rooms Design

**Date:** 2026-12-04  
**Status:** Engineering design for the next implementation phase.

## Goal

Add secure, server-authoritative four-player online card rooms to SW4G, beginning with Seven Khabith. Players enter through the Telegram Mini App, create or join a private room using an invite code, and play in real time. The client never decides whose turn it is, what cards another player holds, or what the match result is.

## Existing foundation

- The Worker source already verifies Telegram Mini App `initData`.
- D1 migration 0003 defines `game_rooms` and `game_room_players`.
- `src/card-game-engine.js` contains tested rules for a four-player Seven Khabith match.
- `getPlayerView()` returns the requesting player's own hand while hiding opponents' hands.
- The current browser game remains a local practice game; online state has not been connected yet.
- The production Worker and production D1 remain untouched.

## Approaches considered

1. **Worker + D1 polling:** simplest deployment model, but every move would contend through a regional database and require polling. It is not the best fit for a live turn-based room.
2. **One SQLite-backed Durable Object per room:** provides a single strongly consistent coordinator for each match, persistent room state, and WebSocket hibernation. It fits the existing Cloudflare stack and is the recommended approach.
3. **Third-party realtime service:** could reduce custom realtime code, but adds a new provider, credentials, cost surface, and another dependency outside the existing architecture.

**Recommended:** approach 2. Use deterministic room routing with `idFromName(roomCode)`, SQLite-backed Durable Objects, and the WebSocket Hibernation API. Use RPC methods for room operations and the DO HTTP handler only for the WebSocket upgrade. Persist authoritative state before broadcasting it. WebSocket attachments retain each connection's verified player ID across hibernation.

## Architecture

- **Worker edge:** verifies Telegram `initData`, checks room access, validates request shape, and routes the user to the room's Durable Object.
- **GameRoom Durable Object:** one instance per invite code. Owns room membership, turn order, the authoritative match state, reconnection state, and expiry alarm.
- **DO SQLite storage:** persists room metadata, players/seats, serialized match state, revision, and idempotency references. In-memory state is reconstructible.
- **WebSocket Hibernation:** keeps clients connected while the room object sleeps. Each socket attachment stores only the player ID and minimal connection metadata.
- **D1:** remains the searchable index and long-term match history. It is not the live source of truth for turns.
- **Client:** cartoon 2.5D table/card UI. It submits actions and renders only the personalized player view returned by the server.

## Room lifecycle

1. An authenticated user creates a room for an active game code.
2. The Worker generates a cryptographically random invite code and routes to the matching Durable Object.
3. The owner joins seat 0. Other authenticated users join using the invite code.
4. The room becomes active only when four unique players have joined.
5. The Durable Object creates a server-shuffled match using Web Crypto and the tested card engine.
6. Every move is validated against the current authoritative state, actor, turn, card ownership, legal move, and rules version.
7. The object writes the next state and revision to durable storage before sending personalized views to connected clients.
8. Reconnecting clients receive the latest view for their own player ID.
9. When a winner is determined, the object records the match result idempotently in D1 and closes the room.
10. A room expiry alarm cleans up abandoned waiting rooms.

## Data model additions

Migration 0004 will add:
- `game_matches`: one record per completed or active match, with a unique match reference and room code.
- `game_match_players`: one row per player with seat, score, XP delta, ELO before/after, and token delta.
- Optional idempotency/event records needed to ensure match completion cannot be applied twice.

The Durable Object has its own SQLite state; it does not share its private SQLite database with D1.

## Security and integrity

- Every public Worker room endpoint requires a valid Telegram Mini App signature and fresh `auth_date`.
- The client cannot supply a player ID, hand, deck, turn, winner, token balance, XP, or ELO as authoritative data.
- The Worker derives player identity from signed Telegram data.
- Invite codes use cryptographic randomness and rate-limited lookup.
- A player may occupy only one seat per room; duplicate join attempts are idempotent.
- Actions include a client request ID and expected revision; duplicate or stale actions do not advance the game.
- Personalized broadcasts never include another player's hand or the draw pile.
- No paid match entry, wager, cash-out, or prize pool. Stars purchases remain fixed digital goods only.
- Gameplay token rewards stay disabled until a server-verified result and an owner-configured reward policy exist.

## Non-goals for this phase

- Random matchmaking queue (separate Matchmaker Durable Object in a later phase).
- Ranking/ELO award calculations and token reward policy.
- Additional classic games beyond the existing Seven Khabith engine.
- Live production deployment or changing the active Telegram webhook.

## Acceptance criteria

- Four distinct authenticated players can create/join and start a private room.
- Two different room codes route to independent Durable Objects.
- Legal actions update one authoritative state and increment revision exactly once.
- Invalid, out-of-turn, duplicate, or stale actions do not change state.
- A player's view never contains another player's hand or the draw pile.
- State and player identity survive Durable Object eviction/hibernation and reconnect.
- Match completion writes one result and cannot double-award any future reward.
- Waiting rooms expire and release their room index.
- Unit and Durable Object integration tests pass; Wrangler dry-run succeeds.
- No remote migration or deployment occurs until the separate staging release gate is approved.
