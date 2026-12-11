# Development progress

Newest first. Keep entries short; link to the matrix and testing report for detail.

## 12 December 2026 — Client and expert accounts; open opportunities (D-044)

- Accounts are now either client or expert. Sign-in page has "I'm a client" / "I'm an expert" doors; sign-up offers the same choice; workspaces are labelled Client and Expert; no switcher between them. Migration `20261212000200` removed the unused client side from existing expert accounts.
- Experts: Opportunities opens on **Client posts** from every area (message straight from the card), with learning requests from every subject on a second tab; the dashboard leads with "New from clients". Clients post at **Post a project**.
- Verified: 227 backend tests (rules for separate accounts and the sign-in doors added; four tests rewritten to the new rules), browser walkthrough (client posts → expert sees it on dashboard and Opportunities → messages; wrong door refused; each type redirected away from the other's area).

## 12 December 2026 — Project board (D-043)

- New project board at `/app/projects`: post a need in one box, browse and search open posts by area, verified specialists message the poster, the poster sees every response and can close the post. In the student and talent navigation.
- Database: `project_posts`; conversations can belong to a project post (`20261212000100_project_board.sql`). Messaging, inboxes, unread counts and message reports generalised to both kinds of thread; held and reported posts use the existing moderation queue.
- Solutions page: tutoring copy removed; new headline; animated, pausable demo of sign up → post → experts reach out → chat; "Post your project, free" leads to the board; skills strips slowed to about 27 px/s (was about 160 px/s).
- Verified: 225 backend tests (8 new), 47 browser tests, axe 0 violations including the board, and a browser walkthrough of post → message → reply → held post.

## 12 December 2026 — AfterClass Solutions and 3D motion (D-042)

- New `/solutions` page pitching end-to-end projects across seven practices, with a live particle-network hero, a rotating 3D orbit of practices, two opposing skills strips, an interactive service explorer with 3D card dealing, six animated example projects (clearly labelled illustrative), and a project process band.
- Homepage: particle network behind the hero, 3D tilt on the hero collage, new "Beyond tutoring" section; "Solutions" in the navigation and footer; contact form gains a "Start a project" topic.
- Pointer-driven 3D tilt added to the motion layer. All motion is off under reduced motion.
- Verified: type-check, lint, browser journeys, responsive checks and axe scans (0 violations) including the new page.

## 12 December 2026 — Glass theme trial (D-041)

- Replaced the dark Aurora theme with a light green glassmorphism theme at the owner's request; added motion to most website sections (scroll reveal, animated green bands, button sheen, card lift, pointer spotlight, floating hero cards, scrolling subjects strip), all switched off under reduced motion.
- Found and fixed during the change: a JavaScript scroll-reveal that edited markup before React took over the page (hid content, raised an error) — replaced with pure CSS scroll-driven animation; a headline word made invisible by two animations; three low-contrast texts.
- Verified: 217 backend tests; 46 browser journeys and responsive checks; axe scans with 0 violations; type-check, lint, production build.

## 4-12 December 2026 — device testing begins; Aurora theme

- Mobile app opened on a real Android phone through Expo Go against staging. First findings fixed: status pills running off cards (all title-and-pill rows now wrap), cut-off tab and segment labels, avatar added to the home greeting.
- **Aurora theme (D-040):** the owner replaced the brand palette with a dark northern-lights theme. Changed at token level for web and mobile; hard-coded colours, overlays, native control colour scheme, print styles, site icon and social image updated. Verified: 217 backend tests, browser journeys and responsive checks, axe scan with 0 violations across public, student, talent, partner and ops pages, production build, and all 61 mobile screens in the runtime simulation.
- The 24-step device checklist is still in progress (steps 1-2 done).

## 2-3 December 2026 — Phase 11: audit, hardening and release readiness

- Security review: 20 findings, 13 fixed, 1 mitigated, 6 open (none P0). Upload quarantine and malware scanning, organisation-scoped database reads, trusted-proxy address handling, least-privilege grants, new throttles. 29 new regression tests.
- Browser tests grew from 37 to 83 (81 run, 2 device-specific skips): booking lifecycle, talent, partner, staff decisions, axe accessibility scans, keyboard checks.
- UX and accessibility fixes: tables on small screens, focus visibility, touch targets, contrast, keyboard-reachable scroll regions. axe: 0 violations.
- Performance indexes for expert search and the community feed.
- Mobile: runtime simulation harness; fixed a crash on the verification screen and organisation-scoped queries; checkout returns to the app. Still no device test.
- Automation: router answers 401 for invalid events; the app requires an explicit acknowledgement. Verified in a real n8n.
- Staging: hardened build released (`8ffc867`) with ClamAV, edge password (API exempt), nightly backups, weekly restore test, watchdog, tagged releases with rollback. Verified from outside: 81 checks plus scanner-outage and database-permission drills. Other sites on the server unaffected.
- Reports: `PRODUCT_AUDIT.md`, `RELEASE_READINESS.md`, `ISSUE_REGISTER.md`, `TESTING_REPORT.md`, `SECURITY_HARDENING.md`, `UX_AUDIT.md`, `ACCESSIBILITY_PERFORMANCE.md`, `MOBILE_TESTING.md`, `N8N_VALIDATION.md`, `INFRASTRUCTURE.md`, `PRODUCTION_DEPLOYMENT_CHECKLIST.md`, `FOUNDER_ACTIONS.md`.
- No product features were added. Payments remain simulated.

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

Maintained in `ISSUE_REGISTER.md` (engineering) and `FOUNDER_ACTIONS.md` (decisions).
