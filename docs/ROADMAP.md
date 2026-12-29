# SW4G roadmap

This roadmap records product goals, not claims of completed implementation. An item is complete only after implementation and test evidence are recorded.

## Phase 1: Reliable baseline

- [ ] Confirm canonical application entry points and supported environments.
- [ ] Make local setup reproducible from a clean checkout.
- [ ] Document exact test, lint, and build commands from package scripts.
- [ ] Ensure CI runs required checks on pull requests.
- [ ] Separate experimental code from the storefront release path.

## Phase 2: Storefront foundation

- [ ] Product data model and admin product management.
- [ ] Product detail pages with clear descriptions, prices, delivery terms, and availability.
- [ ] Secure customer identity and session handling.
- [ ] Persistent order creation and customer order history.
- [ ] Support-ticket creation, storage, notifications, and staff responses.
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

**Release principle:** Make purchasing, delivery, support, and recovery reliable before expanding the feature set.
