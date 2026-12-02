# Outstanding issues register

Status at 3 December 2026, after the Phase 11 audit. Detail and evidence live in the
linked reports; this is the single prioritised list.

- **P0** — release blocker or critical security problem
- **P1** — must be resolved before a commercial beta with real users
- **P2** — improve after initial validation
- **P3** — future enhancement

"Owner" says who can close it: **Eng** (within the engineering team's control),
**Founder** (needs a decision, an account or money), **External** (a professional third party).

## Summary

| Priority | Open |
|---|---|
| P0 | 0 |
| P1 | 7 |
| P2 | 18 |
| P3 | 11 groups |

One P0 (a mobile crash) and eight P1s were found and fixed during the audit; they are listed
under "Fixed during the audit".

There is **no open P0**. Six of the seven open P1s need a founder decision, an external
account or an outside professional; the seventh (S-10b) is engineering work or a recorded risk acceptance.

## Fixed during the audit

| ID | P | Issue | Evidence of fix |
|---|---|---|---|
| M-01 | P0 (mobile) | Verification screen would crash on iOS/Android: bare text inside a view | Web-runtime check clean; **not yet seen on a device** |
| S-01 | P1 | Rate limits could be bypassed by forging the client address header | Regression tests; `TRUSTED_PROXY_HOPS=1` on staging |
| S-02 | P1 | Uploads were served without quarantine or malware scanning | Tests; **verified on staging with real ClamAV** (detected, held during outage, released after) |
| S-10 | P1 | Database gave no tenant isolation (mitigated, see open part below) | Tests; verified on staging as the app role |
| A-01 | P1 | Rejected automation events were acknowledged with "200 OK" and lost | n8n run 13/13; regression test |
| M-02 | P1 | Mobile partner lists could request without the organisation id (wrong or failing data) | Web-runtime check |
| M-05 | P1 | Mobile checkout returned to the web page instead of the app | Code change; **needs a device to confirm** |
| U-1 | P1 | Ops and shared tables unreadable on tablet and phone | Screenshots at 390 px |
| U-2 | P1 | Keyboard focus invisible on dark surfaces | Keyboard test |
| E-01 | P2 | An unverified organisation could send team invitations through the API | Browser test |
| E-02 | P2 | Forms showed raw validator text | Browser test |
| S-03 | P2 | Login CSRF | Regression test; verified on staging (403) |
| S-04–S-09, S-11, S-12 | P2 | Evidence-link schemes, upload size pre-check, webhook flood cap, registration email-bombing, unthrottled password re-checks, failed sign-ins not audited, app role over-privileged, app could run as owner | Regression tests (29 in `security.test.ts`) |
| U-3–U-9 | P2 | Search filter layout, small touch targets, contrast on peach, keyboard-unreachable tables, unnamed workspace switcher | axe 0 violations; keyboard tests |
| A-02 | P2 | n8n 2.x left imported workflows inactive | Setup script; README corrected |
| S-13, S-14, M-03 | P3 | Download links signed with the master key; missing isolation headers; invalid web accessibility props | Tests |

## Open — P1 (before a commercial beta)

| ID | Issue | Owner | What closes it |
|---|---|---|---|
| G-01 | **No production environment.** Staging shares a server with unrelated websites and must hold synthetic data only | Founder | Choose hosting; build per `PRODUCTION_DEPLOYMENT_CHECKLIST.md` |
| G-02 | **Legal documents are drafts**; refund and dispute rules unreviewed | Founder + External | Legal review; publish approved versions |
| S-18 | **No data-retention schedule** beyond sessions and rate-limit counters | Founder + External | Retention periods from the data-protection adviser, then implement deletion jobs (Eng, about 2–3 days) |
| M-11 | **Mobile app never run on a device.** Runtime verified in a browser only | Founder (30 minutes with a phone) then Eng | Run the checklist in `MOBILE_TESTING.md`; fix what it finds |
| G-03 | **No independent security test** | External | Penetration test of the deployed site, API and ops console |
| G-04 | **No error tracking, external uptime monitoring or off-server backups** | Founder (accounts) then Eng (about 1 day) | Accounts for an error tracker, uptime monitor and object storage |
| S-10b | Full per-user row-level security is not in place; partner reads are pinned to one organisation at database level, the rest relies on service checks (tested) | Eng (about 1–2 weeks) or accept for a small pilot | Implement per-request database identity, or record the risk acceptance |

Real payments are deliberately out of scope for the beta (see G-05).

## Open — P2

| ID | Issue | Owner |
|---|---|---|
| G-05 | Real payment provider, jurisdiction and payout countries not decided (blocks any real money; a simulated-payment pilot does not need it) | Founder |
| G-06 | Accessibility not tested with screen readers or disabled users (automated and keyboard checks only) | External / Founder |
| S-15 | Content-Security-Policy allows inline scripts | Eng |
| S-16 | 30-day member sessions, no idle timeout, no token rotation after MFA | Eng |
| S-17 | No edge rate limiting or CAPTCHA on public endpoints | Eng + hosting choice |
| S-19 / A-03 | Automation retention endpoint sends consenting members' names and emails to n8n | Founder + data-protection review |
| S-21 | S3 storage adapter never run against a live bucket | Eng, with G-04 |
| A-04 | n8n duplicate detection keeps only the last 2,000 event ids | Eng |
| A-05 | n8n scheduled workflows (02, 03) not executed inside n8n | Founder or Eng: one click each in the editor |
| M-04 | Mobile: button nested in a pressable card on "My proposals" (screen-reader reachability) | Eng |
| M-06 | Mobile: attachments cannot be downloaded in the app | Eng |
| M-07 | Mobile: deep link opened while signed out is not restored after sign-in | Eng |
| M-09 | Mobile: push notifications need an EAS project and have never been delivered | Founder (account) then Eng |
| T-01 | Browser tests not yet covering: partner-side dispute/cancel, rescheduling, payout retry/hold, staff invitation, automation keys, listing/proposal rejection, appeals | Eng |
| I-01 | Staging backups stay on the same server | with G-04 |
| P-01 | Load test written but never run (needs an isolated environment) | Eng, after G-01 |
| D-01 | `payments.getInvoice` lacks the organisation id; partner invoice page pages through the first 100 | Eng |
| D-02 | No service for staff deactivation or MFA re-enrolment; upheld non-content appeals are recorded but nothing acts on them; no account-export button | Eng |

## Open — P3

| ID | Issue |
|---|---|
| U-10–U-14 | Truncated select value on phones; duplicated prompt on pending completion; blank availability rows default to Monday; peach label reads like an error; tablets use the phone layout |
| U-15 | Refused in-app pages return HTTP 200 with the not-found page (no data exposed; the API returns real 404s) |
| E-03 | `updateRequestAction` swallows an error from the resubmit step |
| M-08 | Mobile lacks listing management, post editing, appeals, MFA enrolment, printable invoices |
| M-10 | Placeholder app icons; light theme only; chip-based date picking |
| S-20 | `npm audit`: 3 moderate advisories in Expo build tooling (the offered fix downgrades Expo) |
| N-01 | Messaging polls every 5 seconds instead of a real-time connection |
| A-06 | n8n placeholder branches need real channels and credentials |
| X-01 | Learn, Careers, Student Life and Plus are not built (by instruction) |
| X-02 | Tax/VAT handling and multi-currency not built |
| X-03 | Trademark clearance for "AfterClass" not done (Founder) |
