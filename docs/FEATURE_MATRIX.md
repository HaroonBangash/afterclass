# Feature matrix

Updated 3 December 2026 after the Phase 11 audit. The talent, partner and staff journeys have moved from "Implemented" to "Tested" where a browser test now drives the real forms (see `TESTING_REPORT.md` section 2.2). Open issues: `ISSUE_REGISTER.md`.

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
| Separate client and expert accounts, two sign-in doors, no role switching (D-044) | Tested | Tested (browser walkthrough and suite) | Partial: mobile has no door choice |
| Organisation workspaces for client accounts | Tested | Implemented | Implemented |
| Profile, notification preferences, consent, data export request, account deletion | Tested | Implemented | Partial |
| Social sign-in / SSO | Deferred | — | — |

## Marketplace

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Talent application, evidence upload, staff verification, skill verification | Tested | Tested (E2E) | Partial (setup flow) |
| Talent public profiles and search | Tested | Implemented | Implemented |
| Service listings (create, moderate, publish) | Tested | Tested (E2E: create) | Browse only |
| Learning requests: draft, submit, edit, cancel | Tested | Tested (E2E) | Implemented |
| Integrity screening with live warning | Tested | Tested (E2E) | Server-side only |
| Human moderation of requests and proposals | Tested | Implemented (ops; API path in E2E) | — |
| Opportunities feed and proposals | Tested | Tested (E2E) | Implemented |
| Proposal comparison with fee breakdown, selection | Tested | Tested (E2E) | Implemented |
| Bookings: scheduling, delivery, completion, cancellation, dispute | Tested | Tested (E2E) | Implemented |
| Bookings: rescheduling, meeting link | Tested | Implemented | Implemented |
| Reviews | Tested | Tested (E2E) | Implemented |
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

## AfterClass Solutions (D-042)

| Feature | Status |
|---|---|
| `/solutions` sales page: seven practices, service explorer, example projects (labelled illustrative), process, calls to action | Implemented; covered by layout and accessibility tests |
| Project board: post a need in one box, browse and filter open posts, specialists message posters, poster sees who responded, close and reopen | Tested (8 service tests: posting, screening and moderator removal, specialist-only contact, one thread per specialist, privacy of threads, closing, blocking, reporting) and walked through in a browser; web only (D-043) |
| Project enquiries to the AfterClass team | Implemented through the contact form ("Start a project" / "Talk to our team") |
| Animated walkthrough of the board on `/solutions` | Implemented; clearly labelled demo with fictional names |
| Project marketplace: quotes, milestones, contracts, project payments, team assembly | Not built — needs a product decision and, for payments, the payment provider (D-009) |
| Real case studies / portfolio | Deferred until there is consented client work |

## Partner organisations

| Feature | Service | Web | Mobile |
|---|---|---|---|
| Application and staff verification, status banners | Tested | Tested (E2E: approve and reject) | Partial |
| Team roles (owner, coordinator, billing, viewer), invitations | Tested | Tested (E2E) | Implemented |
| Pseudonymous learner references | Tested | Tested (E2E) | Implemented |
| Requests on behalf of learners, proposal comparison, checkout, bookings | Tested | Tested (E2E) | Implemented |
| Preferred talent network with team notes | Tested | Implemented | Partial |
| Invoices and spending | Tested | Tested (E2E) | Partial |
| Tenant isolation | Tested | Tested (E2E) | — |
| Ownership transfer; editing verified details | Deferred (support request) | — | — |

## Operations console (web only)

| Feature | Status |
|---|---|
| Role-scoped overview and navigation | Tested (E2E) |
| Queues: verification, requests, moderation | Tested (E2E: approve, reject, clarify, hide) |
| Queues: proposals, listings, appeals | Implemented |
| Bookings, completion review, disputes and cases | Tested (E2E: full and partial refund decisions) |
| Finance: payouts | Tested (E2E: release) |
| Finance: transactions, exceptions, ledger, reconciliation, commission | Implemented; pages smoke-tested on staging |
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
| Row-level security | Partial — partner reads pinned to one organisation by the database (tested, verified on staging); full per-user policies not built (S-10b) |
| Audit log, state history | Tested |
| Rate limiting | Tested |
| File uploads: private, structurally validated, quarantined, malware-scanned before serving | Tested; **verified on staging with real ClamAV** (detection, outage, recovery) |
| S3-compatible object storage adapter | Implemented; never run against a live bucket |
| Outbox, signed delivery, retries, dead letters, replay | Tested |
| n8n workflow templates | Partial — event router executed in n8n (13/13) and fed by the real outbox; scheduled workflows not executed |
| Background worker | Tested (tick functions) |
| Design system and tokens | Tested (tokens); Implemented (components) |
| Mobile app (67 screens, Expo Router) | Partial — 61 screens and 12 flows pass in a browser-based runtime simulation; **never run on a device** |
| iOS/Android native builds, store submission | **Blocked** — needs developer accounts; not attempted |
| Staging deployment | Done — protected (HTTPS, edge password, no indexing), backups with tested restore, tagged releases |
| Production deployment | Not done — no production environment exists |
| LLM-based assistance | Deferred / needs owner decision (D-023) |
| Learn, Careers, Student Life, Plus | Deferred |
