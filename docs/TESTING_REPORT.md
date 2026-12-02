# Testing report

Complete record of what was executed, where, and what was not. Last full run: 3 December
2026. Only executed results are recorded.

Four distinctions run through this report and must not be blurred:

| | What it is | What it is not |
|---|---|---|
| **Local testing** | Tests on the development machine: dev server, Docker PostgreSQL | The deployed production build |
| **Deployed staging testing** | Checks run from outside against `https://afterclass.179.236.248.110.sslip.io` (production build, HTTPS, real ClamAV) | Production; real users; real payments |
| **Mobile web-runtime simulation** | The mobile app's code running in a browser through react-native-web | A phone, an emulator or a simulator. **No device test has been done.** |
| **Automated accessibility checks** | axe rule scans and scripted keyboard tests | Testing with screen readers or by disabled users. **None has been done.** |

## 1. Summary

| Area | Where | Result |
|---|---|---|
| Unit and integration tests (vitest, real PostgreSQL) | Local | **217 passed, 0 failed** (10 files) |
| Browser end-to-end tests (Playwright) | Local, dev server | **81 passed, 0 failed, 2 skipped by design** (8 spec files) |
| Accessibility: axe WCAG 2.0–2.2 A/AA | Local | **0 violations** after fixes: 89 pages across the public site and the student, talent, partner and ops areas, plus all 25 ops pages again as an administrator, each at two widths |
| Accessibility: keyboard | Local | 7 of 7 scripted checks pass |
| Type-check, lint | Local | Pass, all six workspaces |
| Web production build | Local and on the staging server | Pass |
| Staging verification from outside (edge, API, isolation, uploads) | **Deployed staging** | **81 of 81 checks pass**, plus 3 scanner-outage checks |
| Staging browser smoke (4 roles, 43 pages, simulated payment) | **Deployed staging** | **50 of 50 pass** on the final run; the simulated payment (2 further checks) passed on an earlier run and left no unpaid booking to repeat it |
| Real ClamAV: detection, outage, recovery | **Deployed staging** | Pass |
| Database permissions as the application role | **Deployed staging** | Every forbidden operation attempted was refused; organisation scope enforced |
| Backup and restore | **Deployed staging** | Backup written; restore into a throwaway database verified |
| n8n event router | Local n8n 2.1.4 | 13 of 13; 131 real events delivered through an outage |
| Mobile app | **Web-runtime simulation only** | 61 screens, 12 flows pass; **0 device tests** |
| Other sites on the VPS | Deployed | tecbro.co and coursepilot respond 200; their nginx files unmodified |

## 2. Local automated tests

### 2.1 Unit and integration (vitest)

Run against a real PostgreSQL database with every trigger, constraint and grant active.

| File | Covers |
|---|---|
| `core.test.ts` | Fee maths (£100 → £105 / £80 / £25), state machines, permission matrix, integrity screening |
| `tokens.test.ts` | Brand palette, token agreement, text contrast |
| `identity.test.ts` | Registration, 18+ check, verification, throttling, reset, sessions, MFA, staff separation |
| `marketplace.test.ts` | Talent verification, listings, requests, moderation, proposals, selection, expiry |
| `payments.test.ts` | Checkout, signed webhooks, idempotency, balanced ledger, refunds, chargebacks, payouts, reconciliation |
| `bookings.test.ts` | Scheduling, delivery, completion, cancellation, disputes, reviews, database transition guards |
| `tenancy.test.ts` | Cross-student, cross-talent, cross-organisation isolation; organisation roles |
| `community.test.ts` | Groups, posts, moderation, reports, appeals, blocks, events, support |
| `api.test.ts` | HTTP authentication modes, CSRF, validation, automation keys and scopes, outbox delivery, explicit acknowledgement |
| `security.test.ts` | Trusted-proxy address handling, upload quarantine and scanning (ClamAV protocol against a stand-in server), organisation scope at database level, least-privilege grants, throttles, audit of failed sign-ins |

### 2.2 Browser end-to-end (Playwright, Chromium)

Tests create their own users and organisations each run and drive the real forms.

| Spec | Tests | Journeys |
|---|---|---|
| `journeys.spec.ts` | 15 | Public site; register → verify email → request → compare → simulated payment → confirmed; access control; community post and held post |
| `booking-lifecycle.spec.ts` | 8 | Schedule, deliver, confirm, review (second review refused), cancel unpaid and paid, dispute freezes the payout |
| `talent.spec.ts` | 7 | Application with document upload (fake PDF rejected), profile, listing, proposal, delivery, earnings, payout onboarding; pending and rejected talent cannot propose |
| `partner.spec.ts` | 10 | Apply, staff approval and rejection, invitations through captured email, role change, learner references, request, selection, checkout, session, completion, invoices; integrity rules not bypassable; organisation isolation in UI (9 routes) and API (8 reads plus writes) |
| `admin.spec.ts` | 8 | Real TOTP sign-in; verification approve/reject; request approve/clarify/reject; hide a reported post; full and partial refund; payout release; role matrix (5 roles × 8 areas); audit entries with actor and reason |
| `ops.spec.ts` | 1 | Verifier: wrong code refused, scoped navigation, finance refused |
| `a11y.spec.ts` | 12 | axe scans and keyboard checks (section 4) |
| `responsive.spec.ts` | 11 × 2 devices | 54 pages: one `h1`, landmarks, labels, no horizontal overflow, tab-bar order, touch targets |

Two set-up shortcuts are used and documented in `tests/e2e/world.ts`: members are
provisioned through the API (the registration screens are tested in `journeys.spec.ts`),
and "the session start time arrives" is simulated by a database update.

Not covered by browser tests: partner-side dispute and cancellation, rescheduling an
agreed session, payout retry and hold, staff invitation, automation key creation,
rejecting a listing or proposal, appeals. These have service-level tests only (T-01).

## 3. Deployed staging tests

Run from the development machine against the live staging URL after the hardened release
(`8ffc867`). Scripts: `deploy/staging/verify-remote.mjs`, `smoke-browser.mjs`.

### 3.1 Edge and API (81 checks)

- Pages, the ops console and the mail inbox return **401 without the staging password** and 200 with it; `noindex`, HSTS and a content security policy are present; HTTP redirects to HTTPS; the development mailbox is closed.
- **The API is exempt from the browser password and still refuses everything unauthenticated:** 19 protected endpoints (member, organisation, file, ops, finance, automation) return 401 with no credentials; the staging password is not accepted as an API credential; made-up bearer tokens and automation keys are refused; unsigned payment webhooks are refused; cross-site cookie sign-in is refused (403); staff cannot use the mobile client (403); the README demo password does not work.
- **Authorisation:** a student is refused on 7 ops routes; cannot read another student's booking or request; another organisation's owner and a student get 404 on Northfield's organisation, learners, team and overview, and cannot list its requests, bookings, invoices or conversations; a specialist sees their net figure and not the buyer's total.

### 3.2 Upload scanning with a real ClamAV daemon

| Check | Result |
|---|---|
| Clean PDF | Scanned, `clean`, downloadable by its owner through a short-lived signed link, served as an attachment; a tampered link and another member are refused |
| Archive (.docx) hiding the EICAR test string, compressed | **Detected by ClamAV** (`Eicar-Test-Signature`), `infected`, not downloadable |
| Plain EICAR file; executable renamed to .pdf | Rejected before scanning |
| **ClamAV stopped** | Upload stored as `failed` ("scanner unreachable"), **not treated as clean, not downloadable**; site stayed up |
| ClamAV restarted | The worker rescanned the held file; it became `clean` and downloadable |

### 3.3 Database permissions (connected as `afterclass_app` on staging)

Refused: create or drop tables, disable triggers, edit or delete ledger entries and lines,
edit or delete audit events, delete accounts, edit state history, change the fee schedule
or the allowed transitions, jump a booking from awaiting payment to completed, mark a
payout paid directly, self-approve a verification, post a one-sided journal entry (rejected
at commit: "does not balance"), read `pg_authid`, delete migration records. The role is not
a superuser. With the organisation scope set to another organisation, 0 of 2 organisation
requests were visible. Row counts unchanged afterwards.

### 3.4 Browser smoke (production build)

Student (10 pages), specialist (7), partner owner (8) and administrator with a live TOTP
code (18 ops pages) all render with no script errors; a student gets the not-found page
for the ops console; a seeded booking was paid through the clearly labelled simulated
provider and became `confirmed` after the signed webhook.

### 3.5 Operations

- Backup (`pg_dump` + uploads) and an isolated restore: counts match, ledger balanced, 19 guard triggers present. Scheduled nightly; restore test weekly.
- Release with pre-release backup, tagged image and health check: `released 8ffc867`. Migrations applied automatically (3 new).
- Other sites: `tecbro.co` 200, `coursepilot…sslip.io` 200; their nginx site files have their original modification dates; only `afterclass-staging` was edited.

**Not run on staging:** the full Playwright suite (it needs the development mailbox and
creates many accounts), any load test (shared server), the n8n workflows.

## 4. Accessibility

**Automated (local):** axe-core with WCAG 2.0, 2.1 and 2.2 A/AA rules — 0 violations
after fixes on 89 pages across the public site and the student, talent, partner and ops
areas, each at 1440 px and 390 px. The ops console was then scanned again as an
administrator so that all 25 of its pages were really opened (the first pass used a
narrower role): 0 violations. Before fixes: 1 rule on the public site
(`scrollable-region-focusable`), 2 elements in the student workspace (`color-contrast`).

**Scripted keyboard (local):** skip link; visible focus across the homepage's first 45 tab
stops; error summary receives focus on a failed sign-in; `aria-invalid` and
`aria-describedby` wiring; dialog focus trap, Escape and focus return; phone menu;
workspace switcher.

**Not done — needs people:** NVDA, JAWS, VoiceOver, TalkBack, zoom to 400%, high-contrast
mode, reduced motion, voice control, and testing with disabled users. Automated tools find
a minority of real accessibility barriers; **AfterClass cannot yet claim WCAG 2.2 AA
conformance.**

## 5. Performance

- **Staging, public pages (measured, single sequential loads):** first byte 634–735 ms (almost all network distance), largest contentful paint 1.3–1.9 s, layout shift 0, about 178 KB of JavaScript, 273–328 KB total.
- **Database at seed volume:** median statement 0.34 ms, p95 3.3 ms.
- **Database at synthetic scale** (200k posts, 2,000 experts): expert search 4.5–4.9 s → 82–130 ms and community feed 0.9–1.1 s → 8 ms with the new indexes (applied to staging).
- **Not done:** any load test. Scenarios and a k6 script are in `tests/load/` for an isolated environment; the script refuses to target the shared staging host.

## 6. Mobile

**Web-runtime simulation only** (`apps/mobile/runtime-check`): 61 screens render with real
data, 12 flows pass, 0 runtime errors; it found and fixed a crash that would have hit every
verified specialist on a real phone. Type-check and lint pass; JavaScript bundles export for
Android and iOS.

**Not done:** any run on a phone, emulator or simulator; native builds; push; OS deep
links; keyboard and safe-area behaviour; screen readers. The 24-step device checklist is in
`MOBILE_TESTING.md`.

## 7. Automation

See `N8N_VALIDATION.md`. Event router executed inside n8n (13/13) and fed by the real
outbox; scheduled workflows 02 and 03 were **not** executed inside n8n.

## 8. Not tested at all

- Real payments, real payouts, real email delivery (staging uses a mail catcher), SMS.
- Independent penetration testing.
- Browsers other than Chromium (no Firefox, Safari or real mobile browsers).
- Load and soak behaviour; failover; restore of a large database.
- The S3 storage adapter against a live bucket.
- Detection quality of the malware scanner beyond the EICAR test file.

## 9. How to run

```
npm run db:up
npm run test                          # Windows: scripts\test.ps1
npm run db:reset && npm run db:seed
npm run test:e2e                      # all browser specs, about 12 minutes
node apps/mobile/runtime-check/run.mjs        # needs `npm run web` in apps/mobile
node automations/n8n/validate-local.mjs       # needs a local n8n (setup-local.mjs)
node deploy/staging/verify-remote.mjs         # needs the staging variables (see file header)
node deploy/staging/smoke-browser.mjs
```
