# SW4G Cloudflare staging integration

## Safety boundary
- This branch starts from the current `main` project and preserves its storefront and PWA assets.
- The only deploy target here is the isolated `sw4g-staging` Worker and D1 database.
- No production Worker, production database, production bot token, or production Telegram webhook is configured.
- Do not merge this branch or switch the production webhook until every release gate is independently verified.

## Architecture
- Storefront and Mini App: existing `public/` directory.
- Cloudflare Worker API: `src/index.js`.
- Staging database: Cloudflare D1 `sw4g-staging`.
- D1 migrations: `migrations-cloudflare/`.
- Admin API: fail-closed Cloudflare Access JWT validation.
- Telegram integration: disabled until isolated staging credentials and Access policy are configured.

## Safe commands
- `npm run verify`: verify application contracts.
- `npm run typecheck`: parse Worker source.
- `npm run d1:migrate:local`: apply migrations to local test D1 only.
- `npm run deploy:staging`: deploy only the staging Worker using `wrangler.staging.jsonc`.

There is intentionally no production deployment or production migration command in this branch.

## Required staging setup
1. Confirm the staging D1 ID is `e7782f8b-fd69-42b3-adc5-dd555a89c50f`.
2. Deploy the staging Worker and test the public catalog and PWA assets.
3. Configure Cloudflare Access for `/admin.html` and `/api/admin/*`, allowing only the intended administrator.
4. Add separate staging-only Worker secrets if Telegram testing is needed. Never reuse production bot credentials.
5. Test product creation, order lifecycle, payment validation, ticket handling, rate limits, duplicate updates, and audit trails.
6. Only after independent acceptance may a production migration plan be prepared.

## Operational notes
- D1 and the original Hatchable PostgreSQL database are different engines. Their schemas and migration histories must not be mixed.
- Migrations already applied to staging are immutable; future schema changes require a new numbered migration.
- CI uses local D1 and Wrangler dry-run only. It does not deploy or mutate remote databases.
