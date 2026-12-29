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
- Storefront validation workflow for frontend syntax and required PWA assets.

### Separate branch: cloudflare-staging-integration
This branch contains a Cloudflare Worker implementation, D1 migrations, Wrangler staging configuration, validation scripts, tests, and staging workflows. It is not yet integrated into `main`.

The branches currently diverge: `cloudflare-staging-integration` is **129 commits ahead and 17 commits behind** `main` (comparison checked 2026-12-30). A bulk merge is not approved. Review and test changes through a deliberate integration plan and narrowly scoped pull requests.

## Automated validation evidence

For commit `fda20a7ddb26700bec275f7b87c1527b4954531e`, the latest retrieved push-triggered GitHub Actions runs reported:

- `SW4G contract checks`: completed successfully.
- `SW4G staging validation`: completed successfully.

These results establish that the corresponding automated checks passed for that commit. They do **not** establish that the Worker was deployed, that remote D1 migrations were applied, or that production workflows are ready.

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
- [x] Run the contract and staging validation workflows for the recorded commit.
- [ ] Run all required automated checks on the final integration candidate.
- [ ] Verify storefront flows in an isolated staging environment.
- [ ] Verify authentication and authorization.
- [ ] Test order and payment flows using safe test credentials.
- [ ] Back up the database and test restoration.
- [ ] Review D1 migrations in order and verify legacy compatibility.
- [ ] Confirm monitoring and rollback steps.
- [ ] Publish accurate customer-facing policies.
- [ ] Obtain maintainer approval before production release.

Record evidence for each completed feature: code path, test or command, environment, result, and known limitations.
