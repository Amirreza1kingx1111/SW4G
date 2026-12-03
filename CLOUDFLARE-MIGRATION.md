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


## GitHub Actions staging deployment
The deployment workflow is manual and restricted to the `cloudflare-staging-integration` branch. Before using it, add these repository Actions secrets:
- `CLOUDFLARE_API_TOKEN`: a scoped token with Account / Workers Scripts / Edit and Account / D1 / Edit permissions for this account only.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account identifier.

Then open GitHub Actions, choose **Deploy SW4G staging**, select the integration branch, and run it. The workflow validates the source, reconciles the staging-only D1 migration history, and deploys only `wrangler.staging.jsonc`. It does not deploy production or configure the Telegram webhook.

Never paste the API token into source code, a commit, an issue, or a chat message. Use GitHub's encrypted Actions secrets.
