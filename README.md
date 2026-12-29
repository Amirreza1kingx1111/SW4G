# SW4G

**SW4G** is an independent digital storefront project focused on a Persian-first web experience and Telegram integration.

> **Project status:** In development. The default `main` branch contains the storefront frontend and project documentation. The Cloudflare Worker backend and its migration/test workspace currently live on the separate `cloudflare-staging-integration` branch and have not been integrated into `main`.

## Product scope

The intended storefront provides a place to discover digital products, view product information, contact support, and manage customer orders.

The current `main` branch includes:
- Persian right-to-left storefront interface and English language-switch controls.
- Product categories and catalog filtering UI.
- Telegram Web App integration points.
- Order and support-ticket interface elements.
- PWA-related assets and responsive navigation.

The presence of an interface element does **not** prove that its backend workflow is connected or production-ready.

## Branch layout

| Branch | Purpose | Status |
| --- | --- | --- |
| `main` | Storefront frontend and project documentation | Default branch |
| `cloudflare-staging-integration` | Worker API, D1 migrations, Wrangler configs, validation scripts and tests | Separate staging integration branch; not yet integrated |
| Other feature branches | Earlier experiments and focused changes | Review individually before reuse |

The staging integration branch is intentionally isolated. Do not assume its code or deployment configuration is available from a checkout of `main`.

## Cloudflare integration

The Cloudflare implementation and its setup notes are available on the [staging integration branch](https://github.com/Amirreza1kingx1111/SW4G/tree/cloudflare-staging-integration), including [CLOUDFLARE-MIGRATION.md](https://github.com/Amirreza1kingx1111/SW4G/blob/cloudflare-staging-integration/CLOUDFLARE-MIGRATION.md).

The integration branch has a separate Worker and D1 staging configuration. It must not be treated as production-ready. Backups, restoration, authentication, payment lifecycle, migration compatibility, and staging acceptance remain release gates.

## Documentation

- [Project status](docs/PROJECT_STATUS.md)
- [Architecture and branch boundaries](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Contributing](CONTRIBUTING.md)
- [Security policy](SECURITY.md)

## Open-source status

No license is currently declared in this repository. Until the project owner selects and adds a license, all rights remain reserved by default; do not assume the code is licensed for reuse, modification, or redistribution.

## Development and release safety

Do not deploy to production, apply remote database migrations, or change production credentials based only on a local test or a staging branch. Integrate changes through reviewed pull requests, run the required checks on the final merge candidate, verify backups and restoration, and document rollback steps before any production migration.
