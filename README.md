# AfterClass

> University is hard. Doing it alone shouldn't be your only option.

A community-led student services ecosystem: a marketplace for legitimate learning support,
a student community, workspaces for independent experts and partner organisations, and an
operations console — as a responsive web app, a React Native mobile app and one shared backend.

**Status:** audited and hardened; running on a protected staging site. Payments are
**simulated**. Nothing is deployed, no native app has been built or published, and the
legal pages are draft templates. See [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) and
[docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) for exactly what is and is not done.

## Quick start

Requirements: Node.js 22.12+, npm 10+, Docker.

```
npm install
npm run db:up        # PostgreSQL 17 in Docker (127.0.0.1:54329)
npm run db:migrate
npm run db:seed      # synthetic demo data
npm run dev          # http://localhost:3000
```

Optional, in a second terminal: `npm run dev:worker` (reminders, expiry, event delivery, notification email).

No `.env` file is needed for local development; see [.env.example](.env.example) to override defaults.

### Demo accounts

All synthetic, all on the reserved `afterclass.example` domain. Password: `afterclass-demo-2026`

| Sign in as | To see |
|---|---|
| `alex@afterclass.example` | Student workspace (also `priya`, `tom`, `lina`) |
| `maya@afterclass.example` | Verified expert workspace (also `sam`, `aisha`, `leo`, `noah`, `zara`) |
| `kofi@afterclass.example` | An expert still awaiting verification |
| `olivia@afterclass.example` | Partner organisation owner (`ben` is a coordinator) |
| `hana@afterclass.example` | Owner of an organisation awaiting verification |
| `admin@afterclass.example` | Operations console at `/ops` (also `moderator`, `support`, `finance`, `verifier`) |

Staff accounts require a second factor. Get the current code with:

```
npm run dev:totp -- admin@afterclass.example
```

Useful local pages: `/dev/mailbox` (captured outgoing email), `/sandbox/checkout/…` (the
simulated payment provider — reached from a booking's "Continue to payment").

## Commands

| Command | Purpose |
|---|---|
| `npm run dev` / `dev:worker` / `dev:mobile` | Web app / background worker / Expo dev server |
| `npm run db:up` / `db:down` | Start / stop local PostgreSQL |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Create demo data |
| `npm run db:reset` | Drop and re-migrate (local hosts only) |
| `npm run staff:create -- <email> "<name>" <role>[,<role>]` | Invite a staff member |
| `npm run test` | Unit and integration tests (needs the database running) |
| `npm run test:e2e` | Browser tests (needs seeded data) |
| `npm run typecheck` / `lint` / `build` | Static checks and production build |
| `npm run verify` | Type-check, lint, test and build |

**Windows note:** run tests from a shell whose working directory has an upper-case drive
letter (`D:\Afterclass`), or use `scripts\test.ps1`. With a lower-case drive letter vitest
fails with "Cannot read properties of undefined (reading 'config')". Run `npm install`
from the upper-case path too.

## Repository layout

```
apps/web               Next.js 16: public site, /app workspaces, /ops console, /api/v1
apps/mobile            Expo SDK 58 / React Native app (see apps/mobile/README.md)
packages/core          Money, state machines, permissions, integrity screening, schemas
packages/server        Domain services, database access, HTTP API, payment port, worker, scripts
packages/design-tokens Brand palette and tokens
packages/api-client    Typed API client used by mobile
supabase/migrations    PostgreSQL migrations
automations/n8n        n8n workflow templates
tests/e2e              Playwright tests
docs/                  Documentation
AfterClass_*.docx …    Original business documents (unmodified source material)
```

## Mobile

```
npm run dev:mobile
```

Set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env` to an address your phone or emulator can
reach (for example `http://<your-computer-ip>:3000/api/v1`). The app type-checks, lints
and bundles for iOS and Android, but **has not been run on a device or emulator** and no
native build exists.

## Documentation

| Document | Contents |
|---|---|
| [CLAUDE.md](CLAUDE.md) | Project rules and conventions for anyone (or any AI) working on the code |
| [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) | The business, participants and core flow |
| [docs/RELEASE_READINESS.md](docs/RELEASE_READINESS.md) | Is it ready for a beta? Gates, verdict and path |
| [docs/FOUNDER_ACTIONS.md](docs/FOUNDER_ACTIONS.md) | Decisions and actions only the founder can take |
| [docs/ISSUE_REGISTER.md](docs/ISSUE_REGISTER.md) | Prioritised open issues (P0-P3) |
| [docs/PRODUCT_AUDIT.md](docs/PRODUCT_AUDIT.md) | Phase 11 audit of the whole product |
| [docs/FEATURE_MATRIX.md](docs/FEATURE_MATRIX.md) | Every feature: tested, implemented, partial, deferred or blocked |
| [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md) | What was run, the results, and what was not tested |
| [docs/DECISION_REGISTER.md](docs/DECISION_REGISTER.md) | Decisions, reasons, and contradictions between source documents |
| [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | Running locally and hosting |
| [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md) | Environments, backups, releases, monitoring, incident response |
| [docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md](docs/PRODUCTION_DEPLOYMENT_CHECKLIST.md) | Step-by-step checklist for production and every release |
| [docs/SECURITY_HARDENING.md](docs/SECURITY_HARDENING.md) | Security review, fixes and what needs independent testing |
| [docs/UX_AUDIT.md](docs/UX_AUDIT.md), [docs/ACCESSIBILITY_PERFORMANCE.md](docs/ACCESSIBILITY_PERFORMANCE.md) | UX, accessibility and performance findings |
| [docs/MOBILE_TESTING.md](docs/MOBILE_TESTING.md) | Mobile runtime results and the device test checklist |
| [docs/N8N_VALIDATION.md](docs/N8N_VALIDATION.md) | Automation workflow test results |
| [docs/API.md](docs/API.md) | v1 API conventions and route table |
| [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md) | Phases and recommended next steps |
| [docs/DEVELOPMENT_PROGRESS.md](docs/DEVELOPMENT_PROGRESS.md) | Change log and open items |
| [automations/README.md](automations/README.md) | n8n setup and event contracts |
| [supabase/seed/README.md](supabase/seed/README.md) | Demo data |

## Principles that must not be broken

- AfterClass supports learning. It never completes assessed work, sits exams, impersonates students or fabricates research — for anyone.
- Fees: 20% commission from the expert's price, 5% service fee for the buyer, shown before commitment.
- People, not automation, approve verification, payouts, refunds, suspensions and disputes.
- No real money moves until a payment provider and the regulatory position are confirmed.
- No invented testimonials or statistics. Synthetic demo data only.

## Known limitations

See "Not tested" and "Known issues" in [docs/TESTING_REPORT.md](docs/TESTING_REPORT.md)
and the checklist in [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md).
