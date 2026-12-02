# Product audit report — Phase 11

Audit dates: 2–3 December 2026. Scope: the whole product as built — public website, student,
talent and partner workspaces, operations console, mobile app, backend and database,
sandbox payments, automation, and the staging deployment.

Method: earlier documentation was treated as a claim to check, not as evidence. Each area
was re-examined against the running code: source review, new automated tests, a real
browser against the real forms, a real n8n, a real ClamAV daemon, and checks from outside
against the deployed staging site. Related reports: `ISSUE_REGISTER.md`,
`TESTING_REPORT.md`, `SECURITY_HARDENING.md`, `UX_AUDIT.md`,
`ACCESSIBILITY_PERFORMANCE.md`, `MOBILE_TESTING.md`, `N8N_VALIDATION.md`,
`INFRASTRUCTURE.md`, `RELEASE_READINESS.md`.

## 1. Verdict

The web product is sound. The audit found one crash (mobile) and eight issues that had to
be fixed before a beta; all nine are fixed and re-tested. It found **no open P0**. What
remains before real users is mostly outside the code: a production environment, legal
review, a device test of the mobile app, and independent security and accessibility
testing.

Earlier documentation was broadly honest. Its claims that were checked held up, with the
corrections listed in section 3.

## 2. Baseline

### Implemented and tested end to end in a browser (local)

- Registration, age check, email verification, sign-in, throttling, staff two-step sign-in.
- Student: request → moderation → proposals → comparison → simulated payment → scheduling → delivery → completion → review; cancellation (unpaid and paid); dispute.
- Talent: application with document upload, profile, listing, proposal, delivery, earnings, payout onboarding.
- Partner: application, staff verification (approve and reject), team invitations and roles, learner references, requests, selection, checkout, session, completion, invoices.
- Staff: verification, request moderation, community moderation, refunds (full and partial), payout release, role restrictions, audit trail.
- Tenant isolation between students and between organisations, in the UI and the API.
- Integrity rules: prohibited wording is flagged to the author, held for a human, and cannot be bypassed through a partner account.

### Implemented and tested at service level only

Rescheduling, payout retry and hold, chargebacks, reconciliation, appeals, blocks, events
and study groups, support tickets, staff invitation, automation keys, outbox retries and
dead-lettering, expiry jobs.

### Implemented, verified on deployed staging

Production build behind HTTPS; edge password with the API exempt but fully authenticated;
real malware scanning of uploads including outage behaviour; least-privilege database role
and database guards; organisation scope at database level; backup and restore; tagged
release with health check; simulated payment through the signed webhook.

### Implemented, simulated only

The mobile app: every screen and the main flows run in a browser-based runtime against the
real API. It has never run on a device.

### Partial

- Row-level security: partner reads are pinned to one organisation by the database; everything else relies on service-layer checks (which are tested).
- n8n: event router fully exercised; scheduled workflows not executed inside n8n.
- Mobile feature parity: no listing management, post editing, appeals, MFA enrolment or invoices on mobile.
- Push notifications: code path only.

### Not implemented (by decision or dependency)

Real payments and payouts; tax handling; multi-currency; real-time messaging transport;
data-retention deletion jobs; error tracking; Learn, Careers, Student Life and Plus.

## 3. Earlier claims that needed correcting

| Earlier claim | What the audit found |
|---|---|
| "Uploads are private and validated" | True but incomplete: files were served after a structural check only, with no quarantine or malware scan. Now quarantined and scanned; verified with real ClamAV. |
| "Rate limiting on sign-in, registration, reset…" | The limits existed but the client address came from a header the caller controls, so they could be bypassed behind a proxy. Fixed. |
| "Row-level security enabled" | Enabled but with one allow-everything policy: no isolation from the database. Now organisation-scoped for partner reads; the rest documented as service-enforced. |
| "Signed delivery to n8n with retries" | Delivery and retries worked, but a rejected event was answered 200 by the workflow and counted as delivered. Fixed on both sides. |
| "n8n templates import with the CLI" | True, but in n8n 2.x CLI-imported workflows are never activated. Documentation corrected. |
| "Mobile type-checks, lints and bundles" | True, and insufficient: a screen that compiled would have crashed at runtime on a device. Fixed; still no device test. |
| "Structural accessibility checks pass" | True for structure. A rule-based scan then found contrast and keyboard-reachability failures, and the focus ring was invisible on dark surfaces. Fixed. |
| "Organisation team features gated by verification" | The page hid the invitation form for unverified organisations, but the API accepted it. Fixed in the service. |

No earlier claim was found to be fabricated.

## 4. Findings by area

### Security (detail: `SECURITY_HARDENING.md`)

20 findings: 0 P0, 4 P1, 13 P2, 3 P3. Fixed: forged-address rate-limit bypass, unscanned
uploads, login CSRF, unsafe evidence-link schemes, unbounded upload parsing, webhook
flooding, registration email-bombing, unthrottled password re-checks, missing audit of
failed sign-ins, over-broad database grants, the app being able to run as the database
owner. Open: retention schedule (needs legal input), inline scripts in the content
security policy, long sessions without idle timeout, no edge rate limiting.
Reviewed and found sound: password hashing, session token storage, MFA, staff/member
separation, parameterised SQL throughout, no HTML injection points, webhook signature
verification, secrets handling, audit logging of decisions.

### Marketplace and money

The fee rule (20% + 5%, integer minor units) is computed in one place and frozen per
booking. The ledger balances and cannot be edited, including by the application's own
database role (verified on staging). Refunds, disputes and payouts are human decisions with
a recorded reason. No real money path exists.

### Partner isolation

Tested three ways: service tests, browser tests (9 routes, 8 API reads plus writes) and on
staging from outside. One gap found and fixed (invitations by unverified organisations).
Partner requests go through the same integrity screening and human moderation as student
requests.

### UX and accessibility (detail: `UX_AUDIT.md`, `ACCESSIBILITY_PERFORMANCE.md`)

316 page loads crawled at three widths; about 45 screenshots inspected by eye. No broken
links, no overflow. Fixed: unreadable tables on tablet and phone, invisible focus on dark
surfaces, crowded search filters, small touch targets, one contrast failure,
keyboard-unreachable scroll areas. The brand system was preserved; no visible text was
renamed. axe reports 0 violations after fixes. No assistive-technology testing has been done.

### Performance

Fine at seed volume. At synthetic scale two queries were slow (expert search about 4.7 s,
community feed about 1 s); new indexes bring them to about 0.1 s and 8 ms. No load test has
been run.

### Mobile (detail: `MOBILE_TESTING.md`)

One crash and one wrong-data defect found and fixed through runtime simulation. Checkout
now returns to the app. Everything native is unverified.

### Automation (detail: `N8N_VALIDATION.md`)

One delivery defect found and fixed. Automation has no endpoint that can approve, pay,
refund, suspend, verify or moderate, and a valid automation key is refused on staff routes.

### Infrastructure (detail: `INFRASTRUCTURE.md`)

Staging is protected (HTTPS, edge password, no indexing, generated secrets, mail catcher)
and now has backups, a weekly automatic restore test, tagged releases and log rotation.
It shares a server with unrelated websites and is therefore not suitable for real data.

## 5. Technical debt

| Item | Why it matters | Size |
|---|---|---|
| Per-user row-level security (S-10b) | Defence in depth against a missed filter in a service | 1–2 weeks |
| Soft 404s for refused in-app pages (U-15) | Correct status codes for monitoring and crawlers | 2–3 days |
| Polling for messages (N-01) | Cost and latency at volume | 1 week |
| Browser tests for remaining ops and partner flows (T-01) | Regression safety | 3–4 days |
| Mobile parity gaps (M-06, M-07, M-08) | Mobile users need the web for some tasks | 1–2 weeks |
| Local-disk storage on staging; S3 adapter unproven (S-21) | Needed for production | 1–2 days with an account |
| Session hardening and CSP nonces (S-15, S-16) | Standard hardening | 3–4 days |

## 6. External dependencies and launch blockers

| Dependency | Blocks | Who |
|---|---|---|
| Production hosting, domain, email provider, object storage, error tracking | Any real users | Founder |
| Legal review of terms, privacy, integrity policy, refund rules; retention schedule | Any real users | Founder + adviser |
| Payment provider, jurisdiction, payout countries | Any real money | Founder + adviser |
| Apple and Google developer accounts; Expo/EAS project | Mobile builds, push, store testing | Founder |
| Independent penetration test | Commercial beta | External |
| Accessibility testing with assistive technology | Public launch; conformance claims | External |
| Trademark clearance for the name | Public launch | Founder + adviser |
| Moderation, verification, finance and support staffing with procedures | Any real users | Founder |

## 7. Business boundaries — confirmed unchanged

No real payment provider, wallet or escrow was added. Nothing was published to an app
store. Legal pages remain labelled drafts. No feature that completes assessed work exists,
including through partner accounts. Learn, Careers, Student Life and Plus were not started.
No new product features were added in this phase.
