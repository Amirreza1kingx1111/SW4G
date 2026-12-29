# SW4G roadmap

This roadmap records product goals, not claims of completed implementation. An item is complete only after implementation and test evidence are recorded.

## Phase 1: Repository integrity and integration
- [ ] Reconcile `main` and `cloudflare-staging-integration` without a bulk unreviewed merge.
- [ ] Review open pull requests and confirm their base/head branches.
- [ ] Establish reproducible setup from a clean checkout.
- [ ] Run syntax checks, tests, D1 migration tests, and Worker dry-run on the final candidate.
- [ ] Separate storefront release scope from game/arena experiments.
- [ ] Document exact source paths and environment boundaries.

## Phase 2: Secure storefront foundation
- [ ] Product data model and admin product management.
- [ ] Product details with descriptions, prices, delivery terms, and availability.
- [ ] Secure customer identity and session handling.
- [ ] Persistent order creation and customer order history.
- [ ] Support-ticket storage, notifications, and staff responses.
- [ ] Accessible, responsive Persian and English experiences.

## Phase 3: Commerce workflows
- [ ] Select and document supported payment methods.
- [ ] Verify payment callbacks server-side.
- [ ] Make order creation and payment processing idempotent.
- [ ] Add fulfillment status and delivery records.
- [ ] Define cancellation, refund, and dispute procedures.
- [ ] Add audit logs for privileged administrative actions.

## Phase 4: Operational readiness
- [ ] Verify staging and production isolation.
- [ ] Test database backup and restore.
- [ ] Document migration and rollback procedures.
- [ ] Add monitoring and actionable error reporting.
- [ ] Review security, privacy, and data retention.
- [ ] Complete a release candidate checklist before launch.

## Phase 5: Open-source readiness
- [ ] Select an appropriate license as project owner.
- [ ] Publish contribution and security reporting expectations.
- [ ] Add reproducible setup and test instructions.
- [ ] Track real issues, external contributions, releases, and adoption honestly.

**Release principle:** Make purchasing, delivery, support, and recovery reliable before expanding the feature set.
