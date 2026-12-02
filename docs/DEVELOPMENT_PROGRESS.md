# Development progress

Newest first. Keep entries short; link to the matrix and testing report for detail.

## 2 December 2026 — repository and staging

- Code pushed to a private GitHub repository (business documents excluded).
- Docker image and single-VPS staging stack added (`deploy/staging/`).
- Staging deployed on the owner's VPS behind the existing nginx, with its own certificate, generated secrets, a staging-only demo password, a mail catcher and `noindex` headers. Verified: public pages, API health, student sign-in and staff two-step sign-in in a real browser. Existing sites on the server were not modified.

## 2 December 2026 — integration and handover

- Integrated the mobile app, operations console, public site and the talent and partner workspaces.
- Added loading states to every route segment under `/app` and `/ops`.
- Sign-in lockout now counts failed attempts only, so successful sign-ins never lock a member out.
- Contact form rate-limit key is a salted hash, never a raw address.
- Fixed four lint errors from stricter React rules; fixed a duplicate heading on the student receipt page.
- Wrote Playwright tests: journeys, staff console, responsive and structural accessibility on desktop and phone.
- Final verification: 188 unit/integration tests, 36 browser tests, type-check, lint and production build all pass. See `TESTING_REPORT.md`.
- Wrote the documentation set.

## 1 December 2026 — build

- Phase 0: read all source documents; recorded contradictions (`DECISION_REGISTER.md`).
- Phase 1: monorepo, design tokens, `packages/core` (money, states, permissions, integrity, schemas), database schema with guards, migrations, configuration.
- Phase 2: identity, sessions, MFA, staff accounts, organisations and roles.
- Phase 3: talent, verification, listings, requests, moderation, proposals, bookings, reviews.
- Phase 4: fee schedule, simulated provider, webhooks, ledger, refunds, disputes, payouts, reconciliation, invoices.
- Phase 5: community, messaging, notifications, reports, appeals, support.
- Phase 6: v1 HTTP API, web app shell, auth pages, student workspace, community, settings, support.
- Phase 7: outbox, automation API, n8n templates (imported into n8n 2.1.4).
- Seed script creating synthetic demo data through the real services.

## Open items

Owner decisions needed:

1. Payment provider, business jurisdiction, payout countries (D-009, D-010).
2. Legal review of policy drafts and refund rules (D-026).
3. Whether and how to use an LLM for assistance (D-023).
4. Hosting and managed services for a staging environment.

Engineering, in suggested order:

1. Run the mobile app on devices; fix what that reveals; native builds.
2. Object storage adapter and antivirus scanning.
3. Per-tenant row-level security (D-014).
4. Browser automation for ops finance flows and partner/talent booking flows.
5. Return `org_id` from `payments.getInvoice`; staff deactivation and MFA re-enrolment services; handlers for upheld non-content appeals; account data export button.
6. True 404 status for refused in-app pages.
7. Real-time messaging transport; mobile attachment download; deep-link restore after sign-in.
8. Accessibility audit with assistive technology.
