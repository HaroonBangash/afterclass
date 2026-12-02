# Testing report

Only results that were actually executed are recorded here. Last full run: 2 December 2026,
Windows 11, Node 22, PostgreSQL 17 (Docker), Chromium (Playwright).

## Summary

| Check | Command | Result |
|---|---|---|
| Unit + integration tests | `npm run test` (vitest, real PostgreSQL `afterclass_test`) | **188 passed, 0 failed** (9 files) |
| Browser end-to-end tests | `npm run test:e2e` (Playwright, desktop + phone profiles) | **36 passed, 0 failed, 2 skipped by design** |
| Type-check | `npm run typecheck` (web, mobile, core, server, design-tokens, api-client) | Pass, 0 errors |
| Lint | `npm run lint` (web: eslint; mobile: expo lint) | Pass, 0 errors, 0 warnings |
| Web production build | `npm run build` | Pass; every route compiled |
| Migrations | `npm run db:migrate` on an empty PostgreSQL 17 database | Pass (also run on every test-suite start) |
| Demo seed | `npm run db:reset && npm run db:seed` | Pass |
| Mobile JavaScript bundle | `npx expo export --platform android` / `ios` | Pass (1693 / 1543 modules). Bundles only — see "Not tested" |
| n8n templates | `n8n import:workflow` into n8n 2.1.4 | 4 of 4 imported |

The two skipped browser tests are device-specific by design (keyboard skip-link on desktop only; talent tab bar on phone only).

## Unit and integration tests (vitest)

Run against a real database with all triggers and constraints active; nothing is mocked
except time where a test needs to move it.

| File | Tests | What it proves |
|---|---|---|
| `packages/core/test/core.test.ts` | 25 | Fee maths (£100 → £105 / £80 / £25, rounding, refund allocation), state machines, permissions matrix, integrity screening rules, schemas |
| `packages/design-tokens/test/tokens.test.ts` | 4 | Exact brand palette, CSS/TypeScript token agreement, AA contrast of text pairings |
| `packages/server/test/identity.test.ts` | 20 | Registration (enumeration-safe, 18+), email verification, sign-in throttling, password reset, sessions, TOTP MFA, staff/member separation, consent |
| `packages/server/test/marketplace.test.ts` | 28 | Talent application and verification, listings, request lifecycle, moderation, screening, proposals, comparison, selection, expiry |
| `packages/server/test/payments.test.ts` | 31 | Checkout, signed webhooks (bad signature, replay, out-of-order), idempotency, balanced ledger, refunds, chargebacks, payout eligibility and manual release, reconciliation, append-only guards |
| `packages/server/test/bookings.test.ts` | 19 | Scheduling, rescheduling, delivery, completion, cancellation, disputes, reviews, database transition guards, state-machine drift check |
| `packages/server/test/tenancy.test.ts` | 19 | Cross-student, cross-talent and cross-organisation isolation; organisation roles; NOT_FOUND for out-of-scope objects |
| `packages/server/test/community.test.ts` | 15 | Groups, posts, comments, reactions, held posts, reports, moderation actions, appeals, blocks, events, support tickets |
| `packages/server/test/api.test.ts` | 20 | HTTP API: authentication modes, CSRF, validation, error shapes, automation keys and scopes, outbox delivery and retry, retention |

## Browser tests (Playwright)

Run against the development server with seeded demo data.

**Journeys** (`tests/e2e/journeys.spec.ts`, 15 tests):
- Homepage message and four calls to action; redirect to sign-in and back; identical error for wrong password and unknown account.
- Full student journey through the UI: register → refused under 18 → confirm email from the captured message → post a request → live integrity warning → (moderator approves, verified specialist proposes, finance user is refused moderation with 403, moderator approves — via the API with real MFA) → compare with £52.50 total shown → choose → declined payment → successful simulated payment → booking confirmed → receipt listed. Then the specialist sees the same booking through the mobile API with their own figures (£40.00 net, buyer total hidden).
- Access control: member cannot see the ops console; student cannot open another student's booking or request; non-members cannot read an organisation's learners (404); staff are held at the second factor.
- Community: post, reply, and a post soliciting cheating is held and invisible to others.

**Staff console** (`tests/e2e/ops.spec.ts`, 1 test): real password + TOTP sign-in in the browser, wrong code refused, role-scoped navigation, finance pages and API refused for a verifier.

**Responsive and structural accessibility** (`tests/e2e/responsive.spec.ts`, 11 tests × desktop and Pixel 7): 54 pages across the public site and the student, talent and partner workspaces each return 200, have exactly one `h1`, a `main` landmark, `lang="en-GB"`, no horizontal overflow, labelled form controls, named links and buttons, and images with alt text. Bottom tab order checked for all three workspaces; touch targets ≥ 44px; skip link first in tab order.

## Verified manually during development

Recorded by the person or agent who did it; not repeatable automation.

- Operations console: all 33 pages loaded as admin at 390px and 1440px without errors; a request approval made through the form appeared in the audit log with actor, reason and policy version; too-short reasons rejected; moderator redirected away from finance.
- Talent and partner workspaces: every route loaded as approved talent, pending talent, owner, coordinator and pending-organisation owner; a proposal, a learner reference, a partner request and a team invitation were created through the real forms.
- Public site: all 53 sitemap URLs returned 200; contact form validation and delivery to the dev mailbox.
- Screenshots of the homepage, auth pages, student workspace, community and settings were inspected at 1440px and 390px.

## Not tested

Be clear-eyed about these.

- **Mobile app on a device or emulator.** Nobody has watched it run. It type-checks, lints and bundles; layout, navigation, deep links and push are unverified. No native build was made and nothing was submitted to any store.
- **Real payments.** No real provider exists; only the simulated one was exercised.
- **Ops console decision flows in automation:** payout release, refund decisions, automation key creation and staff invitation are covered by service-level tests, but their forms were not exercised in a browser.
- **Talent and partner UI flows in automation:** proposal selection, checkout and session actions from the partner side, talent application with file upload, listing save, role changes. Service-level tests cover the rules; the page forms were not driven end to end.
- **Accessibility beyond structure:** no screen-reader pass, no axe run, no testing with assistive-technology users. Contrast is tested for token pairings only.
- **n8n workflows executing** against a live instance (import only).
- **SMTP delivery** (console adapter and dev mailbox only), **push notifications**, **load/performance**, **security penetration testing**, **browsers other than Chromium**.
- **Production-mode end-to-end run** (`next start`); browser tests ran against the dev server. The production build compiles.

## Known issues

- Refused or missing pages inside the app render the not-found page with HTTP 200 (and `noindex`) rather than a 404 status, because access is checked while the page streams. No data is exposed. API responses use correct 404s.
- In development, Next.js logs "uncached data accessed outside of Suspense" advisories on some navigations. Pages render correctly.
- `payments.getInvoice` does not return the organisation id; the partner invoice page confirms ownership through the organisation's invoice list (first 100).
- Running the browser suite many times within 15 minutes used to trip the per-address sign-in limiter; the Playwright config now presents a per-run client address.

## How to run

```
npm run db:up
npm run test                      # Windows: use scripts/test.ps1 (drive-letter case, see README)
npm run db:reset && npm run db:seed
npm run test:e2e                  # starts the web app if it is not running
```
