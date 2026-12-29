# Architecture notes

This is a high-level map of the SW4G repository, not a substitute for inspecting current source and deployment configuration.

## Storefront

The `public/` directory contains the browser-facing storefront. The visible entry page is `public/index.html`. It is Persian-first and uses right-to-left layout, with an English language-switch control.

The page includes catalog/category navigation, order entry points, support-ticket UI, Telegram links, and PWA-related references. Each UI flow must be traced to its backend handler before it is considered complete.

## Server application

The migration work identifies `src/index.js` as the Worker application entry point. Confirm the current route list, request validation, and authentication behavior directly in source before changing or documenting individual endpoints.

## Data layer

The repository contains SQL migration files under `migrations-cloudflare/` for the Cloudflare D1 migration path. Apply migrations in their intended order and only to the intended environment. Staging and production databases must remain separate.

## Cloudflare and automation

Wrangler configuration files and GitHub Actions workflows support the Cloudflare migration and deployment process. Verify the account, Worker, database binding, environment, and branch settings before running deployment commands.

## Security and operational boundaries

- Keep staging and production resources separate.
- Never commit API keys, bot tokens, database credentials, or customer data.
- Do not treat frontend visibility as proof of backend authorization.
- Validate Telegram Web App data on the server.
- Make database changes through reviewed, ordered migrations.
- Maintain a tested backup and restore path before production data changes.

Update this document with exact source paths, data flows, authentication boundaries, and deployment environments as they are verified. Do not guess endpoint names or environment variables.
