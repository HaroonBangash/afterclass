# Feature matrix

Status vocabulary:

- **Tested** — implemented and covered by automated tests that ran and passed (see `TESTING_REPORT.md`).
- **Implemented** — works and was exercised manually, without dedicated automated coverage of the UI.
- **Partial** — usable but incomplete; the gap is stated.
- **Deferred** — deliberately not built yet.
- **Blocked** — cannot be completed without an external decision or account.

"Service" = business rules in `packages/server` (covered by integration tests). "Web" and "Mobile" = the screens.

## Identity and access

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Registration, 18+ check, policy acceptance, enumeration-safe | Tested | Tested (E2E) | Implemented, not run on a device |
| Email verification, resend | Tested | Tested (E2E) | Implemented |
| Sign-in, sign-out, session list and revoke, throttling | Tested | Tested (E2E) | Implemented |
| Password reset and change | Tested | Implemented | Request only; completion on web |
| TOTP MFA with recovery codes | Tested | Tested (E2E, staff) | Verify only; enrolment on web |
| Staff accounts: invitation, mandatory MFA, roles (admin, moderator, support, finance, verifier) | Tested | Tested (E2E) | Not applicable (web only by design) |
| Workspace switching (student / talent / partner) | Tested | Implemented | Implemented |
| Profile, notification preferences, consent, data export request, account deletion | Tested | Implemented | Partial |
| Social sign-in / SSO | Deferred | — | — |

## Marketplace

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Talent application, evidence upload, staff verification, skill verification | Tested | Implemented | Partial (setup flow) |
| Talent public profiles and search | Tested | Implemented | Implemented |
| Service listings (create, moderate, publish) | Tested | Implemented | Browse only |
| Learning requests: draft, submit, edit, cancel | Tested | Tested (E2E) | Implemented |
| Integrity screening with live warning | Tested | Tested (E2E) | Server-side only |
| Human moderation of requests and proposals | Tested | Implemented (ops; API path in E2E) | — |
| Opportunities feed and proposals | Tested | Implemented | Implemented |
| Proposal comparison with fee breakdown, selection | Tested | Tested (E2E) | Implemented |
| Bookings: scheduling, rescheduling, meeting link, delivery, completion, cancellation | Tested | Implemented (payment and confirmation in E2E) | Implemented |
| Reviews | Tested | Implemented | Implemented |
| Saved experts, direct requests to an expert or listing | Tested | Implemented | Partial |
| Automatic expiry of stale requests, proposals and unpaid bookings | Tested | — (worker) | — |
| Match suggestions for staff (rule-based) | Tested | Implemented | — |

## Money (sandbox only)

| Feature | Status |
|---|---|
| Fee schedule: 20% commission + 5% buyer fee, versioned, frozen per booking | Tested |
| Simulated payment provider with hosted checkout, clearly labelled | Tested (E2E) |
| Signed, idempotent, replay-safe webhooks | Tested |
| Double-entry ledger, append-only, balance enforced by the database | Tested |
| Refunds (full and partial), disputes, chargebacks — decided by finance staff | Tested (service); ops forms Implemented |
| Payout eligibility and manual release, holds, retry | Tested (service); ops forms Implemented |
| Reconciliation against the provider, finance exceptions | Tested (service); ops pages Implemented |
| Receipts, invoices, talent statements, printable | Implemented |
| Real payment provider (cards, payouts, KYC) | **Blocked** — provider, jurisdiction and payout countries not confirmed |
| Tax/VAT handling | Deferred — schema has a tax account; rules need advice |
| Multi-currency | Deferred |
| Wallets, stored balances, escrow | Not built by decision (D-010) |

## Community and communication

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Groups, posts, comments, reactions, saved posts, helpful marks | Tested | Tested (E2E: post, reply) | Implemented |
| Held-for-moderation posts | Tested | Tested (E2E) | — |
| Events and RSVPs, study groups | Tested | Implemented | Partial |
| Reports, blocks, moderation cases, appeals | Tested | Implemented | Report and block only |
| Direct messaging with attachments | Tested | Implemented (5-second polling) | Implemented; attachment download on web only |
| In-app notifications, email notifications | Tested | Implemented | Implemented |
| Push notifications | Partial — code path exists, never exercised | — | Needs EAS project and devices |
| Support tickets, public contact form | Tested | Implemented | Implemented |
| Real-time transport (WebSocket/SSE) | Deferred | — | — |

## Partner organisations

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Application and staff verification, status banners | Tested | Implemented | Partial |
| Team roles (owner, coordinator, billing, viewer), invitations | Tested | Implemented | Implemented |
| Pseudonymous learner references | Tested | Implemented | Implemented |
| Requests on behalf of learners, proposal comparison, bookings | Tested | Implemented | Implemented |
| Preferred talent network with team notes | Tested | Implemented | Partial |
| Invoices and spending | Tested | Implemented | Partial |
| Tenant isolation | Tested | Tested (E2E) | — |
| Ownership transfer; editing verified details | Deferred (support request) | — | — |

## Operations console (web only)

| Feature | Status |
|---|---|
| Role-scoped overview and navigation | Tested (E2E) |
| Queues: verification, requests, proposals, listings, moderation, appeals | Implemented |
| Bookings, completion review, disputes and cases | Implemented |
| Finance: transactions, payouts, exceptions, ledger, reconciliation, commission | Implemented |
| People, organisations, support desk | Implemented |
| Analytics, audit log, platform settings, staff management, automation keys and dead letters, privacy requests | Implemented |
| Mandatory written reason on every decision, audited | Tested (service); Implemented (UI) |
| Account data export button; staff deactivation other than suspension; acting on upheld non-content appeals | Partial — service exists or is missing as noted in `TESTING_REPORT.md` |

## Public website

| Feature | Status |
|---|---|
| Homepage, explore, expert and service pages, how it works, students, talent, partners, pricing, community, about | Tested (structure, E2E) |
| Resources (6 guides), FAQ, help centre (18 articles, search) | Tested (structure) |
| Policy pages (terms, privacy, academic integrity, community guidelines) — **draft templates, labelled** | Implemented; **Blocked** on legal review |
| Contact form | Implemented |
| Sitemap, robots, icon, social image, error and not-found pages | Implemented |

## Platform

| Feature | Status |
|---|---|
| PostgreSQL schema, 7 migrations, database guards | Tested |
| Non-owner runtime role | Tested |
| Per-tenant row-level security | Partial — enabled with a permissive app-role policy (D-014) |
| Audit log, state history | Tested |
| Rate limiting | Tested |
| File uploads: private, validated structurally | Tested; antivirus and object storage Deferred |
| Outbox, signed delivery, retries, dead letters, replay | Tested |
| n8n workflow templates | Partial — import verified, not executed |
| Background worker | Tested (tick functions) |
| Design system and tokens | Tested (tokens); Implemented (components) |
| Mobile app (67 screens, Expo Router) | Partial — type-checks, lints, bundles; **never run on a device** |
| iOS/Android native builds, store submission | **Blocked** — needs developer accounts; not attempted |
| Production deployment | Not done (by instruction) |
| LLM-based assistance | Deferred / needs owner decision (D-023) |
| Learn, Careers, Student Life, Plus | Deferred |
