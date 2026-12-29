# SW4G project status

**Status:** In development  
**Product:** Digital storefront  
**Maintainer-reported real users:** Approximately 2  
**Production readiness:** Not established

## Product scope

SW4G is a digital storefront with a Persian-first interface and Telegram integration. The visible interface contains catalog categories, product filtering, account/order entry points, support-ticket UI, and PWA-oriented elements.

## Present in the repository

- Storefront frontend under `public/`.
- Persian RTL page structure and English language-switch controls.
- Product category and catalog interface.
- Telegram Web App script integration.
- Order and support UI entry points.
- Cloudflare Worker-oriented server code and Wrangler configuration in the migration workspace.
- D1 migration files, validation scripts, and GitHub workflow definitions.
- Additional game/arena-related code and tests from earlier development work.

A file or UI element being present is not proof that its complete workflow is connected, tested, or deployed.

## Not confirmed as production-ready

- End-to-end purchase and digital delivery.
- Payment integration and reconciliation.
- Persistent orders and customer order history.
- Support ticket storage, notifications, and staff responses.
- Admin authentication, authorization, and auditability.
- Server-side validation of Telegram Web App identity data.
- D1 migration safety, backup restoration, and production compatibility.
- Production deployment, monitoring, and rollback.
- Published privacy, sales, refund, and support policies.

## Release checklist

- [ ] Confirm production and staging source of truth.
- [ ] Review environment variables and secrets without exposing values.
- [ ] Run existing automated checks.
- [ ] Verify storefront flows in staging.
- [ ] Verify server-side authentication and authorization.
- [ ] Test order and payment flows in a safe test environment.
- [ ] Back up the database and test restoration.
- [ ] Review D1 migrations in order.
- [ ] Confirm monitoring and rollback steps.
- [ ] Publish accurate legal and customer-support policies.
- [ ] Obtain maintainer approval before production release.

Record evidence for each completed feature: code path, test or command, environment, and known limitations.
