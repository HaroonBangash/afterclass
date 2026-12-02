# UX and visual audit

Phase 11, 2–3 December 2026. Scope: the public website and the student, talent, partner
and operations workspaces, as actually rendered.

## How it was done

- A Playwright crawler loaded every navigation destination plus key detail pages and forms
  in each area at **1440 px (desktop), 820 px (tablet) and 390 px (phone)**: 24 public
  pages, 26 student pages, 12 talent pages, 11 partner pages, 25 operations pages, and the
  empty states of a freshly registered member (11 pages). **316 page loads** in total.
- For every load it recorded: HTTP status, horizontal overflow (and which element caused
  it), heading count, console and page errors, undersized touch targets, and every internal link.
- Full-page screenshots were taken of all of them. I looked at contact sheets covering
  about 45 of these screenshots (listed below); the rest were checked by the crawler only.
- Every internal link found was then requested with the right session and checked for a
  not-found or error page.
- Tablet width had never been checked before this audit.

Screenshots viewed by eye: public home, explore, services and pricing at 820; student home,
experts, request with proposals at 1440; student home, new request, booking detail and
community at 820; student home, experts, request, conversation and settings at 390; talent
dashboard, opportunity detail and profile at 1440; partner dashboard, team and talent
network at 1440; partner dashboard and invoices at 820; partner team, requests and settings
at 390; ops overview, payouts, accounts and analytics at 820; ops overview, request review,
ledger, staff and audit log at 390; seven empty states at 390; and after-fix captures of
earnings, expert search, home and explore.

## Overall judgement

The interface is consistent and holds the brand: flat colour, ink outlines, one offset
shadow, pills only for status, no gradients, no stock-template hero patterns, no invented
social proof. The student area reads as warm and encouraging, the talent area is dense and
task-led, and the partner area is plain and procedural. Empty states explain what will
appear and offer the next step. No page overflowed horizontally at any of the three widths,
and no page had a missing or duplicated main heading.

The problems found were specific rather than systemic. None is a release blocker.

## Issues

| # | Sev | Where | Problem | Status |
|---|---|---|---|---|
| U-1 | P1 | Ops tables on tablet and phone (Accounts, Request review, Audit log, and every other table) | Columns were crushed instead of scrolling: email addresses wrapped one fragment per line (a row was about 190 px tall at 820 px), request titles wrapped one word per line, audit actions broke mid-word (`paym nt.c ptur d`). | **Fixed in code.** The shared table now has a sensible minimum width and first-column width and scrolls sideways inside its card; the email and action cells no longer use `break-all`. Checked by eye on the same shared table in talent Earnings at 390 and 820 px; the ops pages themselves could not be re-screenshotted afterwards (staff sign-in limiter, see Links) and should be looked at once. |
| U-2 | P1 | Keyboard focus on dark and grape surfaces (site footer, ops sidebar and top bar, student hero, dark cards) | The focus ring is deep grape, which is close to invisible on Midnight Ink (under 2:1). Keyboard users lost their place in the footer and the ops navigation. | **Fixed.** The ring switches to lime on those surfaces. |
| U-3 | P2 | Expert search on phone (student workspace and public Explore) | Six stacked filter fields filled the whole first screen; results started about 900 px down. | **Fixed.** Filters sit two to a row on phones; results now start roughly 300 px higher. |
| U-4 | P2 | Expert search on desktop (student workspace) | Six narrow columns truncated the selected values ("Any languag", "Recommenc"). | **Fixed.** Four columns, search spans two. |
| U-5 | P2 | Site footer on phone | Footer links were 19 px tall and tightly stacked, below the 24 px minimum target size. | **Fixed.** Links have vertical padding (about 31 px). |
| U-6 | P2 | Homepage hero on phone | "Become an expert" and "Explore AfterClass Partners", two of the four primary calls to action, were 23 px tall. | **Fixed.** 43 px. |
| U-7 | P2 | Community group header | Back link and eyebrow were grape on the peach accent (3.7:1). | **Fixed.** Ink on accent colours. |
| U-8 | P2 | Scrolling tables everywhere | A sideways-scrolling table could not be reached or scrolled from the keyboard. | **Fixed.** Scroll containers are focusable, labelled regions. |
| U-9 | P2 | App shell | The workspace switcher was a plain list, so screen-reader users could not jump to it and it had no name. | **Fixed.** It is a navigation landmark named "Workspace". |
| U-10 | P3 | Expert search on phone | With two filters to a row, a long selected value can lose its last letter or two ("Any languag"). | Open. Acceptable trade for U-3; shorten the option labels if it bothers people. |
| U-11 | P3 | Booking detail when completion is pending | The status banner ("Did the session go ahead as agreed?") and the action card ("Confirm your session") say nearly the same thing one after the other. | Open. Harmless; merge when the booking page is next touched. |
| U-12 | P3 | Talent weekly availability | Three blank rows default to "Monday" with empty times, which looks like data. | Open. |
| U-13 | P3 | Community | The Student Lounge label uses Peach Pop, which can read as an error colour next to status pills. | Open. A design choice; revisit with real users. |
| U-14 | P3 | Tablet (820 px) | Tablets get the phone layout (top bar and bottom tabs) with wide content. It works and nothing overflows, but a sidebar would use the space better from about 900 px. | Open. |
| U-15 | P3 | Detail pages in the app | A refused or missing page shows the not-found page with HTTP 200. | Open, previously documented. No data is exposed. |

No visible text, label, heading or button name was changed by this audit. The only markup
additions that tests could notice are a `navigation` landmark named "Workspace" and
`region` landmarks around scrolling tables.

## Links

Every internal link collected from the public site (67 distinct), student workspace,
talent workspace and partner workspace was requested with the matching session:
**no broken links, no not-found pages, no error pages.**

The operations console's links were collected (all 25 pages loaded correctly as an
administrator at three widths), but the follow-up link check for the console could not be
completed: by then repeated staff sign-ins from concurrent test runs had tripped the
sign-in limiter. That check is outstanding; the console pages themselves were loaded
again, signed in, by the accessibility run.

## States

- **Empty states** (new member): home, requests, bookings, messages, saved experts,
  payments and notifications each explain what belongs there and offer one clear action. Good.
- **Error states**: the sign-in and registration forms show a summary, move focus to it and
  mark the fields (covered by automated tests, see `ACCESSIBILITY_PERFORMANCE.md`). Other
  forms use the same component but were not individually submitted with bad input.
- **Loading states**: every `/app` and `/ops` route has a skeleton. They were not
  screenshotted individually; they appear only for a few hundred milliseconds locally.

## Touch targets

Buttons, inputs, tabs and navigation items are 44 px tall. The crawler's "small target"
list on phones was otherwise links inside sentences (exempt from the target-size rule) and
the visually hidden skip link. The two real cases are U-5 and U-6.

## Not done

- No testing with real students, experts or partner staff. Everything above is expert
  review plus automation.
- Individual form error states beyond sign-in and registration.
- The mobile app (covered separately).
- Browsers other than Chromium; real phones and tablets.

## Files changed

- `apps/web/src/app/globals.css` — focus ring on dark surfaces
- `apps/web/src/components/ui/primitives.tsx` — table minimum widths, focusable scroll region
- `apps/web/src/components/ops/ui.tsx` — focusable scroll region
- `apps/web/src/components/app/shell-nav.tsx` — workspace switcher landmark
- `apps/web/src/components/marketing/site-chrome.tsx` — footer link targets
- `apps/web/src/app/(marketing)/page.tsx` — hero link targets
- `apps/web/src/app/(marketing)/explore/page.tsx`, `apps/web/src/app/app/student/experts/page.tsx` — filter layout
- `apps/web/src/app/(marketing)/talent/page.tsx`, `apps/web/src/app/ops/analytics/page.tsx` — focusable scroll regions
- `apps/web/src/app/app/community/g/[slug]/page.tsx` — contrast on accent header
- `apps/web/src/app/ops/people/page.tsx`, `apps/web/src/app/ops/audit/page.tsx` — cell wrapping
