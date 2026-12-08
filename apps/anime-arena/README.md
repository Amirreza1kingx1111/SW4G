# SW4G ANIME ARENA

A mobile-first, turn-based tactical RPG prototype built with Next.js, React and Phaser.

## Stack
- Next.js App Router with static export
- React
- Phaser 3.90 (WebGL with Canvas fallback)
- TypeScript combat rules
- Cloudflare Pages for the static web client
- Planned: Cloudflare Worker API, D1 persistence, R2 game assets, Durable Objects for coordinated multiplayer rooms

## Local development
```sh
npm install
npm run dev
```

## Verification
```sh
npm test
npm run build
```

The current battle is a local sandbox. It does not authenticate accounts, persist progression, grant online rewards, or perform server-authoritative combat yet.
