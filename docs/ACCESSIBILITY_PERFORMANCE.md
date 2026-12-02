# Accessibility and performance

Phase 11, 2–3 December 2026. Everything here was measured; where something was not
measured it says so.

## Accessibility

### Automated checks (axe-core)

`tests/e2e/a11y.spec.ts` runs axe-core with the WCAG 2.0, 2.1 and 2.2 level A and AA rule
sets on every page below, at **1280 px and again at 390 px**, because the navigation,
tables and tab bars are different markup at each width.

| Area | Pages | Scans | Violations when first scanned | After fixes |
|---|---|---|---|---|
| Public site | 23 | 46 | 1 — `scrollable-region-focusable` (earnings table on `/talent`, phone) | 0 |
| Student workspace, community, settings, support | 21 | 42 | 2 elements — `color-contrast` 3.7:1 (grape link and eyebrow on the peach community header), at both widths | 0 |
| Talent workspace | 10 | 20 | first scanned after the table and focus fixes | 0 |
| Partner workspace | 10 | 20 | first scanned after the table and focus fixes | 0 |
| Operations console | 25 | 50 | first scanned after the table and focus fixes | 0 |

Read the talent, partner and ops rows carefully: they were scanned for the first time
after the shared table and focus changes had been made, so there is no "before" figure for
them. The ops scan ran as the support role; pages outside that role redirect to the
overview, so finance-only and admin-only pages were scanned as the overview, not as
themselves. An administrator scan of those pages is outstanding.

Automated rules find roughly a third of real accessibility barriers. Passing them is
necessary, not sufficient.

### Keyboard behaviour (automated, real key presses)

| Check | Result |
|---|---|
| Skip link is the first Tab stop, visible when focused, and moves focus into the main content | Pass |
| The first 45 Tab stops on the homepage all show a visible focus indicator (outline of 2 px or more) | Pass |
| A failed sign-in moves focus to the error summary | Pass |
| Registration field errors set `aria-invalid` and point to their message with `aria-describedby` | Pass |
| Dialogs: focus moves in, stays in (the page behind is inert), Escape closes, focus returns to the opening button | Pass (report dialog) |
| Phone menu opens and closes with Enter | Pass |
| Workspace switcher is a named navigation landmark and works with Enter | Pass, after adding the landmark |

### Problems found and fixed

1. **Focus ring invisible on dark surfaces.** The deep-grape ring had under 2:1 contrast on
   the footer, the ops sidebar and the grape hero. axe does not test this; it was found by
   looking. The ring is now lime on dark and grape surfaces.
2. **Scrolling tables unreachable by keyboard.** All sideways-scrolling tables are now
   focusable regions with a name.
3. **Grape text on accent colours** in community group headers (3.7:1) now uses ink.
4. **Workspace switcher had no landmark or name.** Now `navigation` "Workspace".
5. **Small touch targets**: footer links and the two hero text links on phones.

Token-level contrast (text colours on their intended backgrounds) is covered by the
existing unit test in `packages/design-tokens`.

### Not tested — needs people

No screen reader or other assistive technology was available in this environment. **None
of the following has been done**, and all of it should be before a public launch:

- NVDA and JAWS on Windows, VoiceOver on macOS and iOS, TalkBack on Android: reading
  order, form and error announcements, live updates (new messages, notifications), the
  proposal comparison, tables, and status pills.
- 200% and 400% zoom, text-spacing overrides, Windows high-contrast mode.
- Voice control and switch access.
- `prefers-reduced-motion` behaviour was not checked.
- Cognitive load and plain-language review of the longer forms.
- Testing with disabled students.
- The mobile app has had no accessibility testing of any kind.

Until that happens the honest claim is "built to WCAG 2.2 AA and passes automated checks",
not "WCAG 2.2 AA conformant".

## Performance

### Page timings on staging (production build)

Measured with Chromium through Playwright against
`https://afterclass.179.236.248.110.sslip.io`, one page at a time, a fresh browser context
per page (so every load pays for a new TLS connection), before HTTP basic authentication was
added to staging. Twelve public pages, desktop and phone profiles. No signed-in pages, and
no load was applied.

| Measure | Desktop (1366×768) | Phone (390×844) |
|---|---|---|
| Time to first byte | 652–735 ms | 634–696 ms |
| First and largest contentful paint | 1.42–1.92 s | 1.30–1.62 s |
| Cumulative layout shift | 0 (one page 0.001) | 0 |
| JavaScript transferred | 177–181 KB | 177–181 KB |
| CSS transferred | 11 KB | 11 KB |
| Fonts transferred | 49 KB | 49 KB |
| Total transferred | 273–328 KB | 273–301 KB |
| Requests | 16–35 | 16–24 |

The very first request after the server had been idle took 3.67 s to first byte (home
page, desktop). Every later load was in the ranges above.

**Where the time goes.** Three single `curl` requests per URL from the same machine showed
TCP connect about 0.22 s and TLS complete at about 0.46 s, with the first byte arriving
0.20–0.25 s later, for both `/api/v1/health` and `/api/v1/talent`. That last step is one
network round trip. So of the roughly 670 ms to first byte, nearly all is distance between
this test machine and the server (three round trips of about 0.22 s); server processing is
a few milliseconds. Users near the server, or on a kept-alive connection, will see far less.

Against the usual "good" thresholds (LCP under 2.5 s, CLS under 0.1) every page passes
from this location. These are lab measurements from one place on one connection, not field data.

### Database

Statement timing was switched on for the application role for a few minutes while the API
was exercised and other test suites were running (26,415 statements, development and test
databases together), then switched off again.

| | Duration |
|---|---|
| Median | 0.34 ms |
| 95th percentile | 3.3 ms |
| 99th percentile | 6.4 ms |

At seed-data volume nothing is slow; the slowest regular read was the ops overview's queue
counts (median 7.8 ms). That says little about real volume, so the real list queries were
replayed with `EXPLAIN ANALYZE` in a scratch copy of the database loaded with synthetic
rows: 200,000 posts, 100,000 requests (30,000 open), 2,000 approved experts, 60,000
moderation cases, 500,000 audit events and 300,000 rate-limit rows. The scratch database
was dropped afterwards.

| Query | Before | After the new indexes | Cause |
|---|---|---|---|
| Expert search (`talent.searchTalent`) | 4,545–4,870 ms | 82–130 ms | A per-expert sub-query scanned every moderation case |
| Community feed (`community.listFeed`, all groups) | 903–1,070 ms | 8 ms | No index could serve "newest posts anywhere"; all posts were sorted |
| Opportunities for an expert | 43–92 ms | unchanged | Already indexed |
| Bookings list, conversations list, notifications, audit list | 0.1–3 ms | unchanged | Already indexed |
| Rate-limit pruning | 357 ms (full scan) | 53 ms on the selective case | Primary key leads with the bucket, not the time |

The fix is `supabase/migrations/20261203000100_performance_indexes.sql` (three indexes).
It has been applied only to the scratch database. **It still needs applying to the
development, test and staging databases** with the normal migration command.

Known ceilings that remain:

- Expert search loads up to 300 candidates with about eight sub-queries each and ranks them
  in the application. Fine for hundreds of experts; move ranking into SQL or a materialised
  score before thousands.
- Free-text search uses `ILIKE '%term%'` on expert, request, listing and admin lists. That
  is a sequential scan by design; add trigram indexes (`pg_trgm`) when those tables grow.
- The feed query's `visible OR (mine AND pending)` condition prevents use of the partial
  per-group index. Splitting it into a `UNION ALL` would let both indexes work.

### API response times

Local API timings taken during this audit are **not reported as results**: the development
server was compiling on demand and serving two other test suites at the same time, so the
same health-check endpoint varied between 0.06 s and 1.2 s. The quiet-moment figures
(0.06–0.08 s for expert search and request lists in development mode) are consistent with
the database numbers above but are not a benchmark. A proper API benchmark belongs with the
load test below, against a production build.

### Load testing

Not run. Staging shares a server with other live sites, so loading it would be
irresponsible, and no isolated environment exists yet. `tests/load/` contains a k6 script
with four scenarios (baseline, ramp, spike, soak), a realistic traffic mix, targets, and a
guard that refuses to run against the shared staging host. See `tests/load/README.md`.

### Recommendations

1. Apply the index migration everywhere (P1 before beta: it removes a multi-second search at modest volume).
2. Run the baseline and spike scenarios against an isolated copy of the staging stack before inviting pilot users.
3. Put the site behind a CDN or host it near the first university, so first-byte time is not dominated by distance.
4. Add `pg_stat_statements` in staging and production so slow queries are visible continuously.
5. Collect real-user web vitals once there are real users.
