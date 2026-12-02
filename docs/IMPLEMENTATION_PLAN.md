# Implementation plan

The work was organised in the phases set by the master brief. Status here is a summary;
`FEATURE_MATRIX.md` has the per-feature detail and `TESTING_REPORT.md` the evidence.

| Phase | Scope | Status |
|---|---|---|
| 0 — Discovery | Read every source document, record contradictions, choose the architecture | Done |
| 1 — Foundations | Monorepo, design tokens, core domain package, database schema and guards, migrations, configuration, CI-ready scripts | Done |
| 2 — Identity and tenancy | Registration, email verification, sessions, password reset, MFA, staff accounts, organisations, roles and permissions | Done |
| 3 — Marketplace | Talent profiles and verification, service listings, requests, moderation, proposals, comparison, selection, bookings, sessions, delivery, completion, reviews | Done |
| 4 — Money | Fee schedule, simulated provider, checkout, webhooks, ledger, refunds, disputes, payouts, reconciliation, invoices | Done (sandbox only) |
| 5 — Community and communication | Groups, posts, comments, reactions, events, study groups, messaging, notifications, reports, blocks, support tickets | Done |
| 6 — Surfaces | Public website, student / talent / partner workspaces, operations console, mobile app | Done; mobile verified by type-check, lint and bundle export only |
| 7 — Automation | Outbox, signed delivery, scoped keys, n8n templates, rule-based assist | Done; templates imported, not run end to end |
| 8 — Hardening and handover | Tests, accessibility and responsive checks, documentation, readiness report | Done to the level recorded in `TESTING_REPORT.md` |

## Recommended next steps

In priority order. Items 1–3 need owner decisions.

1. **Choose the payment provider and confirm the regulatory position** (D-009, D-010). Then implement the adapter behind `PaymentProvider`, with provider-hosted onboarding for talent payouts.
2. **Legal review** of the policy drafts and refund/dispute rules; data-protection documentation.
3. **Decide on managed infrastructure** (hosting, Postgres, object storage, email) and run a staging deployment.
4. Object storage adapter and antivirus scanning for uploads.
5. Per-tenant row-level security (D-014).
6. Native builds on physical devices; push notification verification; store preparation.
7. Independent security test and accessibility audit.
8. Real-time messaging transport.
9. Closed pilot with one university community and a small vetted talent cohort; tune integrity rules and moderation procedures on real cases.
10. Later pillars: Learn, Careers, Student Life, Plus.

## Working method

- Business rules live in `packages/core` and `packages/server`; every surface is a client of them.
- Each feature lands with service-level tests against a real PostgreSQL database.
- Decisions are recorded in `DECISION_REGISTER.md` when made, not afterwards.
- Status claims are made only for what was executed; see `TESTING_REPORT.md`.
