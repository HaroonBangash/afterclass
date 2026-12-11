# Project context

## What AfterClass is

"University is hard. Doing it alone shouldn't be your only option."

AfterClass is a community-led student services ecosystem for adult (18+) university
students. It connects students with vetted independent experts and partner organisations
for **legitimate learning support** — tutoring, explanation, feedback on the student's own
work, study skills, language practice — and surrounds that marketplace with a peer community.

It is explicitly **not** a homework-completion service. The platform must never facilitate
contract cheating, impersonation, exam misconduct, fabricated research or the completion of
assessed work, by any participant including partner organisations.

## Ecosystem

| Pillar | Status in this build |
|---|---|
| Marketplace (requests, proposals, bookings, payments) | Built |
| Community (groups, posts, events, study groups) | Built |
| Talent (expert workspace, verification, earnings) | Built |
| Partners (organisation workspace, learners, team) | Built |
| Learn, Careers, Student Life, Plus | Later; the data model and navigation leave room for them |

## Participants

- **Students** — post learning requests, compare proposals, book, pay, learn, review; take part in the community. Every member account has the student capability.
- **Talent** — independent experts. Apply, are verified by staff, publish service listings, respond to opportunities, deliver sessions, are paid out.
- **Partner organisations** — tutoring companies, language schools, societies. Apply, are verified, then post requests on behalf of pseudonymous learners with a team (owner, coordinator, billing, viewer).
- **Staff** — separate accounts with mandatory MFA and one or more roles: admin, moderator, support, finance, verifier.

## Commercial model

- 20% commission deducted from the talent's price, 5% service fee added for the buyer.
- Example: £100 session → buyer pays £105, talent receives £80, platform keeps £25.
- Fees come from a versioned fee schedule and are frozen into each booking at selection.
- All amounts are integer minor units. Currency in this build: GBP.

## The core marketplace flow

1. A student (or partner coordinator) writes a learning request and confirms it is for learning support. Text is screened for integrity risk.
2. A moderator approves, rejects or asks for changes. Nothing is published automatically.
3. Verified talent see the opportunity and send proposals (teaching plan, scope, price). Proposals are moderated by default.
4. The buyer compares proposals with full fee breakdowns and chooses one. A booking is created with frozen terms.
5. The buyer pays through the hosted checkout of the (simulated) payment provider. The booking is confirmed only when the signed webhook arrives.
6. Both sides agree session times, the talent delivers and marks delivery, the buyer confirms completion (or staff do after review).
7. The talent's earning becomes eligible; finance staff release the payout. Either side can leave a review. Disputes and refunds are decided by finance staff.

## Brand

**Aurora theme** (owner decision, 12 December 2026 — replaces the original light palette).
Night sky `#060D17`, raised surface `#0D1B29`, aurora green `#2EE694` (primary), aurora teal
`#2FDDB5` (feature bands), emerald `#0B4A38`, ocean `#0E3F5E`, violet `#3B2C7A`, slate
`#15293A`, pale mint text `#EAFFF6`. Space Grotesk headlines, Plus Jakarta Sans body. Flat
surfaces with a soft aurora glow at the top of each page; no glass or heavy shadows, pills
only for status, no fabricated testimonials or statistics.

The original brand palette (Electric Grape, Fresh Lime, Peach Pop, Daydream Blue, Warm
Canvas, Midnight Ink, Soft Lavender) is recorded in the source documents and in git history.

## Source documents

Kept unmodified in the repository root:

| Document | Used for |
|---|---|
| `AfterClass_Master_Business_Blueprint_v2.docx` | Vision, ecosystem, commercial model |
| `AfterClass_Master_PRD_v0_1.docx` (and an identical ` (1)` copy) | Functional requirements |
| `AfterClass_Product_Design_UX_v0_1.docx`, `AfterClass_Interactive_Prototype.html` | UX, brand, navigation |
| `AfterClass_Master_Technical_Architecture_v0_1.docx`, `AfterClass_Database_Schema_v0_1.sql` | Architecture and schema baseline |
| `AfterClass_MVP_Development_Handover_v0_1.docx` | Earlier MVP notes (its Python/SQLite archive is not in the repository) |
| `AfterClass_Go_to_Market_Strategy_v0_1.docx`, `AfterClass_Launch_Tracker_v0_1.xlsx` | Launch context |

Where these disagree with the later master development brief, the brief wins. The
contradictions are recorded in `DECISION_REGISTER.md`.

## What is deliberately not real yet

Real payments, real payouts, app-store builds, production hosting, legal review of the
policy pages, antivirus scanning of uploads and any LLM-based assistance. See
`FEATURE_MATRIX.md` and `DEPLOYMENT_GUIDE.md`.
