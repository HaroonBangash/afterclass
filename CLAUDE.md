# AfterClass — project knowledge

AfterClass is a community-led student services ecosystem: a marketplace for legitimate
learning support, a student community, a workspace for independent experts ("talent") and
one for partner organisations, with an operations console for staff.

Read `docs/PROJECT_CONTEXT.md` for the business, `docs/DECISION_REGISTER.md` before changing
anything architectural, and `docs/FEATURE_MATRIX.md` for what is real, partial or deferred.
The original business documents (`AfterClass_*.docx/.sql/.html/.xlsx` in the repository
root) are source material: **never edit or overwrite them**.

## Non-negotiable product rules

- **Academic integrity.** The platform must never facilitate contract cheating,
  impersonation, exam misconduct, fabricated research or completing assessed work. This
  applies to students, talent and partner organisations alike. Screening lives in
  `packages/core/src/integrity.ts`; humans make the decision.
- **Money.** 20% talent commission + 5% buyer fee, read from the versioned fee schedule,
  frozen into each booking. Integer minor units only. £100 → buyer pays £105, talent £80,
  platform £25. Use `calculateFees` in `packages/core/src/money.ts`; never do fee maths elsewhere.
- **Payments are simulated.** Only the labelled `simulated` provider exists. Do not add a
  real provider, wallet or escrow without an explicit decision (D-009).
- **Humans decide.** Automation and "assist" features may suggest and summarise. They must
  not approve payouts, suspend users, resolve disputes or authorise high-risk services.
- **Verification is earned.** Registration never marks anyone verified.
- **Client and expert accounts are separate** (D-044): an account hires or works, never both; check `actor.accountType`.
- **Adults only (18+).** Legal pages are draft templates and are labelled as such.
- **No fake social proof.** No invented testimonials, statistics, logos or reviews.
- **Synthetic data only.** No real personal data or secrets in the repository.

## Layout

```
apps/web            Next.js 16 app: public site, member workspaces (/app), ops console (/ops), v1 API mount
apps/mobile         Expo / React Native app (Expo Router), talks to the v1 API
packages/core       Pure domain logic: money, state machines, permissions, integrity screening, zod schemas
packages/server     Domain services, PostgreSQL access, v1 HTTP API, payment provider port, worker, scripts
packages/design-tokens  Brand palette and tokens (TS + Tailwind @theme CSS)
packages/api-client Typed client for the v1 API (used by mobile)
supabase/migrations Forward-only SQL migrations (plain PostgreSQL, Supabase-compatible)
automations/n8n     Importable n8n workflow templates
tests/e2e           Playwright browser tests
docs/               Project documentation (keep it current)
```

## Commands

```
npm install
npm run db:up        # PostgreSQL 17 in Docker on 127.0.0.1:54329
npm run db:migrate   # apply migrations
npm run db:seed      # synthetic demo data (password: afterclass-demo-2026)
npm run db:reset     # drop everything and re-migrate (local hosts only)
npm run dev          # web on http://localhost:3000
npm run dev:worker   # background worker (outbox, reminders, expiry)
npm run dev:mobile   # Expo dev server
npm run test         # vitest: unit + integration against the afterclass_test database
npm run test:e2e     # Playwright (needs seeded data and a running or startable web app)
npm run typecheck && npm run lint && npm run build
```

**Windows:** run vitest from a shell whose working directory uses an upper-case drive
letter (`D:\Afterclass`, not `d:\Afterclass`), or use `scripts/test.ps1`. A lower-case
drive letter loads modules twice and vitest fails with "Cannot read properties of
undefined (reading 'config')".

## Architecture rules

- **Modular monolith.** All business rules and every authorisation check live in
  `packages/server/src/modules/*`. Web pages and server actions call those services
  in-process with an `Actor`; the mobile app calls the same services through
  `/api/v1`. Never authorise in the UI alone, and never query the database from `apps/web`.
- **Out-of-scope objects return NOT_FOUND**, not FORBIDDEN, so identifiers cannot be probed.
- **State changes go through the state machines** in `packages/core/src/states.ts`. The
  database enforces the same transitions (`allowed_transitions` + triggers); a drift test
  compares the two. Change both together, in a new migration.
- **Ledger, audit log, state transitions, policy acceptances and fee schedules are
  append-only** (triggers and revoked grants). Correct with a new entry, never an update.
- **Side effects go through the outbox** (`emit` in `platform.ts`), in the same
  transaction as the change that caused them.
- **Migrations are forward-only.** Before the first real deployment the existing files were
  edited in place; after it, only add new files. The app connects as `afterclass_app`,
  never as the owner.
- **Next.js 16 specifics:** `cacheComponents` is on. Request-time data must sit behind
  `<Suspense>` or a `loading.tsx`; `params`/`searchParams` are Promises; `proxy.ts`
  replaces middleware; run `npx next typegen` before `tsc` for `PageProps<"/route">`.
  Every route segment with a page under `/app` and `/ops` has a `loading.tsx`.
- **Design system: the Glass theme** (owner decision D-041, 12 December 2026, a trial that
  replaced the dark Aurora theme). Light and vibrant: a pale mint canvas with soft green light,
  frosted-glass cards and panels, deep green animated bands where a strong section is wanted
  (homepage hero, integrity section, calls to action, footer). Use tokens from
  `packages/design-tokens` and the classes in `apps/web/src/app/globals.css`; never hard-code a
  colour. Token names are historical slots — read them by role (see the header of
  `packages/design-tokens/src/index.ts`): `grape` = primary action (forest green, `white` text),
  `white` = surface (glass on the web), `canvas` = page, `ink` = text, `lime`/`peach`/`blue`/
  `lavender` = tinted surfaces with `ink` text, `band` = the green band base.
  Glass and motion rules sit unlayered at the end of `globals.css`. Motion: animated bands,
  scroll-reveal (pure CSS scroll-driven animation — never JavaScript that edits React-owned
  markup), sheen on primary buttons, lift on link cards, a pointer spotlight on glass
  (`components/motion.tsx`), floating hero cards and a subjects strip. All of it is off under
  `prefers-reduced-motion`, and Playwright runs with reduced motion. Pills only for status.
  Space Grotesk for headlines, Plus Jakarta Sans for body. Every text/background pair must pass
  WCAG 2.2 AA (token test plus axe scan). Receipts and invoices print dark-on-white.
  The mobile app uses the same palette but no blur or motion yet.

## Working conventions

- British English in user-facing copy.
- Update `docs/DEVELOPMENT_PROGRESS.md`, `docs/FEATURE_MATRIX.md` and, for decisions,
  `docs/DECISION_REGISTER.md` with the change. Record test results in
  `docs/TESTING_REPORT.md` only when the tests were actually run.
- Be precise about status: implemented / tested / partial / deferred / externally blocked.
- Stop and ask before anything involving real money, legal commitments, external
  accounts, publishing, irreversible data changes or a major architecture change.
