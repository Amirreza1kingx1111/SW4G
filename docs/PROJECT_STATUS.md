# SW4G project status

**Status:** In development  
**Product:** Digital storefront with Telegram integration  
**Production readiness:** Not established  
**Maintainer-reported real users:** Approximately 2

## Current repository state

### Default branch: main
- Storefront frontend under `public/`.
- Persian RTL page structure and English language-switch controls.
- Product category and catalog interface.
- Telegram Web App integration points.
- Order and support UI entry points.
- Project and contributor documentation.

The Worker backend, Wrangler configuration, D1 migrations, automated tests, and Cloudflare workflows are not present on the current `main` revision.

### Separate branch: cloudflare-staging-integration
This branch contains a Cloudflare Worker implementation, D1 migrations, Wrangler staging configuration, validation scripts, tests, and staging workflows. It is not yet integrated into `main`.

The two branches have diverged (125 commits ahead and 11 behind at the time of this update). A bulk merge is not approved. Review and test changes through a deliberate integration pull request.

## Not confirmed as production-ready

- End-to-end purchase and digital delivery.
- Payment integration and reconciliation.
- Persistent orders and customer order history in the deployed environment.
- Support ticket storage, notifications, and staff responses.
- Admin authentication and authorization in the deployed environment.
- Telegram identity validation and webhook configuration in production.
- D1 migration safety, backup restoration, and production compatibility.
- Production deployment, monitoring, and rollback.
- Published privacy, sales, refund, and support policies.

## Release checklist

- [ ] Reconcile the default branch with the staging integration branch.
- [ ] Review open pull requests and their target branches.
- [ ] Run all automated checks on the final integration candidate.
- [ ] Verify storefront flows in an isolated staging environment.
- [ ] Verify authentication and authorization.
- [ ] Test order and payment flows using safe test credentials.
- [ ] Back up the database and test restoration.
- [ ] Review D1 migrations in order and verify legacy compatibility.
- [ ] Confirm monitoring and rollback steps.
- [ ] Publish accurate customer-facing policies.
- [ ] Obtain maintainer approval before production release.

Record evidence for each completed feature: code path, test or command, environment, result, and known limitations.
