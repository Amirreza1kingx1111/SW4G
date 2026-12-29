# SW4G

**SW4G** is an independent digital storefront project focused on presenting and delivering digital products through a Persian-first web experience, with Telegram integration.

> **Project status:** In development. The storefront is not presented as a fully launched or production-verified service. The repository has an early user base (approximately two real users, as reported by the maintainer).

## What the project is

SW4G is intended to provide a unified place to discover digital products, view product information, contact support, and manage customer orders. The current interface includes:

- A Persian right-to-left storefront with an English language switch.
- Product categories and catalog filtering.
- Telegram Web App integration points.
- Order and support-ticket interface elements.
- PWA-related assets and responsive navigation.
- A dark visual identity for the SW4G brand.

Some interface elements are previews or integration points. Their presence in the frontend does **not** by itself mean that the related backend workflow is complete or production-ready.

## Technology and infrastructure

The repository contains a Cloudflare-oriented migration and deployment workspace, including Worker source, Wrangler configuration, D1 migration files, and automated validation scripts/workflows. Exact setup commands and required environment variables must be checked against the current configuration files before running or deploying the project.

The existing production deployment must not be replaced or migrated until the migration checks, data backup, restore procedure, and release gates have been verified.

## Repository map

| Path | Purpose |
| --- | --- |
| `public/` | Storefront interface and static assets |
| `src/` | Server-side application code |
| `migrations-cloudflare/` | Cloudflare D1 schema migrations |
| `scripts/` | Validation and migration checks |
| `.github/workflows/` | CI and deployment workflows |
| `docs/` | Project, operations, and contributor documentation |

Some game/arena-related modules and experiments are also present in the repository. Treat them as separate development scope until their relationship to the storefront and their release status are explicitly documented.

## Development status

The project is under active development and requires further verification before a public production launch. Contributors should distinguish between UI that is implemented, backend workflows that are connected and tested, staging-only infrastructure, and features that are planned or incomplete.

See [Project status](docs/PROJECT_STATUS.md), [Architecture notes](docs/ARCHITECTURE.md), and the [Roadmap](docs/ROADMAP.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a change. For security-sensitive reports, follow [SECURITY.md](SECURITY.md).

## Deployment safety

Do not deploy to production, apply database migrations to a production database, or change production secrets based only on a local test. Follow the repository's current release-gate documentation and verify backups and restoration before any migration.

## License

No license grant is stated in this repository documentation. Unless a license file is added by the project owner, do not assume that the source code may be redistributed, modified, or used under an open-source license.
