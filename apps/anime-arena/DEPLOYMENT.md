# Deployment notes

This app is intentionally isolated from the existing SW4G storefront.

- Git branch: `anime-arena-rebuild`
- Cloudflare Pages project: `sw4g-anime-arena-stage`
- Root directory: `/apps/anime-arena`
- Build: `npm install --no-audit --no-fund && npm run build`
- Output: `out`
- Deployment mode: preview branch only; the main SW4G storefront is not modified.

The current build is a static Next.js export. Game state is a local prototype only. Persistent profiles, authoritative Worker APIs, D1 storage, and multiplayer coordination will be added as separate milestones after the front-end build is verified.
