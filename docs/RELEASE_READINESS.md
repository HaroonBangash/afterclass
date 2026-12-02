# Release readiness

Assessment date: 3 December 2026. Target: a **controlled, invitation-only beta** — a small
cohort of real students and vetted specialists, on the web, with **simulated payments**
(no real money). Evidence for every line is in `TESTING_REPORT.md`; open items are in
`ISSUE_REGISTER.md`.

## Answer

**The software is technically ready for a controlled web beta. The business is not yet
ready to run one.** Nothing in the code blocks it: there is no open P0 and the engineering
P1s found in the audit are fixed and re-tested, including on the deployed staging site.
What blocks real users is a production environment, legal review, staffing, and the
independent checks below — none of which engineering can complete alone.

- **Web beta with simulated payments:** ready once gates 9–14 are closed.
- **Mobile beta:** **not ready.** The app has never run on a device.
- **Real payments:** **not ready and not in scope.** No provider is approved.
- **Public launch:** not ready.

## Gates

Status: **Pass** (verified), **Conditional** (works, with a stated limit), **Open** (not done), **Blocked** (needs a founder decision or an outside party).

| # | Gate | Status | Evidence / what is missing |
|---|---|---|---|
| 1 | Critical user journeys (student, talent, partner, staff) | **Pass** | 81 browser tests locally through the real forms; smoke test on staging for all four roles |
| 2 | Marketplace permissions | **Pass** | Role matrix (5 staff roles × 8 areas), pending/rejected talent cannot propose, students refused on ops routes — locally and on staging |
| 3 | Partner isolation | **Pass** | Service tests, browser tests, and from outside on staging; pinned at database level for partner reads |
| 4 | Academic-integrity controls | **Pass** | Screening, human moderation, held posts; partner route cannot bypass |
| 5 | Financial integrity and reconciliation (simulated) | **Pass** | Ledger append-only and balanced by the database (verified as the app role on staging); refunds, payouts and reconciliation tested; payment confirmed on staging through the signed webhook |
| 6 | Security hardening | **Conditional** | 13 of 20 findings fixed and 1 mitigated, no open P0. Open P2s: CSP inline scripts, session idle timeout, edge rate limiting. **Independent penetration test not done (gate 12)** |
| 7 | Upload safety | **Pass** | Quarantine and real ClamAV scanning verified on staging, including scanner outage |
| 8 | Backup and restore | **Conditional** | Verified on staging; nightly backup and weekly restore test scheduled. Backups are on the same server; no point-in-time recovery |
| 9 | Production environment | **Blocked** | Does not exist. Staging shares a server with other websites and must not hold real data |
| 10 | Error monitoring and alerting | **Open** | On-server watchdog only. Needs an error tracker and external uptime checks (accounts) |
| 11 | Legal review | **Blocked** | Terms, privacy, integrity policy, refund rules and the data-retention schedule are drafts |
| 12 | Independent security test | **Blocked** | Not commissioned |
| 13 | Support and operations procedures | **Open** | Console exists; no named moderators, verifiers, finance or support staff, no written procedures, no on-call |
| 14 | Commercial pilot readiness | **Open** | No pilot cohort, onboarding script, feedback loop or success measures agreed |
| 15 | Accessibility | **Conditional** | 0 automated violations; keyboard checks pass. **No assistive-technology testing.** No conformance claim can be made |
| 16 | Performance | **Conditional** | Good at pilot scale; indexes added for growth. No load test run |
| 17 | Mobile runtime testing | **Open** | Web-runtime simulation only. Device checklist ready (30 minutes with a phone) |
| 18 | Payment provider approval | **Blocked** | Not required for a simulated-payment beta; required before any real money |
| 19 | Trademark clearance | **Blocked** | Not required for a closed beta; required before public launch |
| 20 | Automation | **Conditional** | Event router verified; scheduled workflows need one manual run; not needed for the beta |

## What "controlled beta" must mean

These limits are part of the readiness judgement. If any is dropped, the judgement no longer holds.

1. **Invitation only**, tens of users, one community.
2. **Simulated payments only.** Sessions in the pilot are free or settled outside the platform by explicit agreement; the platform records no real money.
3. **Web only** until the mobile device checklist passes.
4. **A dedicated production environment** — not the shared staging server.
5. **Approved legal text** shown to participants, with a clear "beta" notice and how their data is handled.
6. **Named humans** for moderation, verification and support, available during the pilot.
7. **No assistive-technology claim**, and a direct route for participants to report barriers.

## Path to the beta

| Step | Owner | Effort |
|---|---|---|
| Decide hosting, domain, email provider; create accounts | Founder | 1–2 days |
| Build production per `PRODUCTION_DEPLOYMENT_CHECKLIST.md`; error tracking; off-server backups | Eng | 3–4 days |
| Legal review and retention schedule | Founder + adviser | 1–3 weeks elapsed |
| Implement retention jobs once periods are known | Eng | 2–3 days |
| Penetration test and fixes | External + Eng | 1–2 weeks elapsed |
| Mobile device checklist; fix findings | Founder (30 min) + Eng | 2–5 days |
| Recruit and brief pilot staff; write procedures | Founder | 1–2 weeks elapsed |
| Dress rehearsal on staging with the pilot staff | All | 1 day |

## Go / no-go checklist for the beta day

- [ ] All P0 and P1 items in `ISSUE_REGISTER.md` closed or risk-accepted in writing by the founder.
- [ ] Production checklist complete; restore test passed on production within the last 7 days.
- [ ] Automated suites green on the release commit; staging verification scripts green on production (with production credentials).
- [ ] Error tracker receiving events; uptime monitor alerting a real phone.
- [ ] Approved legal pages live; policy versions bumped.
- [ ] Moderator, verifier and support cover confirmed for the first two weeks.
- [ ] Payment provider still set to `simulated`; pilot participants told so.
- [ ] Rollback rehearsed (`release.sh --rollback`).
