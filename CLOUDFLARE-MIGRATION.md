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


## Telegram bot connection and diagnostics

The Worker contains a Telegram Bot API integration, but source code alone does not mean the bot is connected. The live connection requires a deployed staging Worker, a working staging D1 schema, two staging-only Worker secrets, and a registered webhook.

### Required staging Worker secrets

Set these as **Worker secrets**, never as plaintext variables or committed files:

- `TELEGRAM_BOT_TOKEN`: token issued by BotFather for the dedicated staging bot.
- `TELEGRAM_WEBHOOK_SECRET`: a separate random value of 32-64 characters using only letters, digits, underscores, and hyphens.

Use a separate staging bot. Do not reuse the production bot token. Never paste either secret into chat, GitHub issues, source code, or commits. The account owner should configure these in Cloudflare Dashboard → Workers & Pages → sw4g-staging → Settings → Variables and Secrets. A parent/guardian should supervise account credential changes.

### Connection sequence

1. Restore and verify the staging D1 database. The health check requires both `telegram_updates` and `orders` tables.
2. Deploy the staging Worker only after the D1 release gate passes.
3. Add the two secrets above to the staging Worker.
4. Configure Cloudflare Access for the admin route and verify the authorized administrator.
5. Open the protected admin setup action `POST /api/admin/telegram-webhook` once. It registers the staging webhook, bot commands, and Mini App menu button.
6. Check `GET /api/telegram/health` for safe configuration and database readiness (it never returns secret values).
7. Check protected `GET /api/admin/telegram-status` for Bot API identity, actual webhook URL match, pending updates, and Telegram's last webhook error.
8. Send `/start` to the dedicated staging bot and test Mini App launch, identity verification, channel membership, support tickets, and test-mode Stars only.

### Diagnostics endpoints

- Public, non-secret readiness: `GET /api/telegram/health`.
- Admin-only Telegram Bot API status: `GET /api/admin/telegram-status`.
- Admin-only webhook registration: `POST /api/admin/telegram-webhook`.

A successful source build is not proof of Telegram connectivity. The bot is considered connected only when the readiness endpoint passes, the admin status confirms the expected webhook URL with no recent delivery error, and a real `/start` test succeeds.
