# Decision register

Decisions made while building, with the reasoning, so they can be challenged. "Owner
decision needed" marks items that must not be changed or resolved without the business owner.

## Contradictions between source documents

The master development brief is the latest instruction and wins.

| # | Earlier documents say | Master brief says | Resolution |
|---|---|---|---|
| C-01 | PRD/architecture list native mobile apps as post-MVP | Cross-platform iOS/Android source is a required deliverable | Expo app built against the shared API. No store builds made. |
| C-02 | Role switcher, service catalogue and partner workspace are P1/P2 | Student, talent and partner workspaces required | All three built, with a workspace switcher. |
| C-03 | Handover describes a Python/SQLite MVP | PostgreSQL, shared backend, React Native + Expo | New TypeScript codebase. The MVP archive is not in the repository, so nothing was migrated from it. |
| C-04 | Schema v0.1 uses floating/decimal amounts in places and has no ledger | Integer minor units, proper financial infrastructure | New schema with integer minor units and a double-entry ledger. v0.1 was used as a naming baseline only. |
| C-05 | Two PRD files in the root | — | Byte-identical; treated as one. Neither was modified. |
| C-06 | Earlier docs imply automatic matching/approval in places | Humans decide; AI must not approve | All approvals are manual. Matching is a suggestion shown to staff. |

## Architecture

| # | Decision | Why | Consequence / revisit when |
|---|---|---|---|
| D-001 | Modular monolith in TypeScript: `packages/server` holds all domain services; one framework-neutral v1 HTTP API | One team, one deployable, one place for authorisation | Split a module out only when it needs independent scaling |
| D-002 | Web calls services in-process; mobile uses `/api/v1`; both pass through the same service functions | Web and mobile cannot disagree about permissions | Keep route handlers thin |
| D-003 | Plain PostgreSQL 17, forward-only SQL migrations in `supabase/migrations` | Runs locally in Docker with no paid service; deployable to Supabase, RDS or Neon | Supabase-specific features are not relied on |
| D-004 | First-party authentication (scrypt, opaque session tokens stored hashed, TOTP MFA) behind an `auth_subject` mapping | No external account needed to run; provider can be swapped later | Moving to a managed auth provider is a contained change |
| D-005 | Private schema `afterclass`, non-owner runtime role `afterclass_app`, database-level guards (transition triggers, append-only tables, balanced-journal constraint, payout-release guard, tenant composite keys) | Defence in depth: a service bug cannot corrupt money or state history | Guards must be changed with the code, in a migration |
| D-006 | Next.js 16 (App Router, cache components) for web; Expo SDK 58 / React Native 0.88 with Expo Router for mobile | Current stable versions at build time; real native UI rather than a WebView | — |
| D-007 | Transactional outbox for domain events; signed, retried delivery to n8n; scoped, hashed API keys for the few endpoints automation may read | Automation never gets database credentials and cannot act on money or accounts | Add scopes deliberately |
| D-008 | Local-disk private file storage with structural validation, behind a small storage interface | Runs anywhere | **Production needs** object storage and an antivirus scanner |

## Money

| # | Decision | Why | Status |
|---|---|---|---|
| D-009 | Only a clearly labelled **simulated** payment provider exists. Configuration refuses any other value. | The payment processor, business jurisdiction and payout countries are not confirmed | **Owner decision needed** before any real provider is integrated |
| D-010 | No stored balance, wallet or informal escrow. The ledger records what the provider holds; money moves only as provider payments, refunds and transfers. | Holding client money can be a regulated activity | Legal advice needed with D-009 |
| D-011 | Payout release is manual by finance staff (`payments.payout_release = manual`) | The brief forbids automated payout approval | An automatic mode is a setting, off by default |
| D-012 | Refunds and disputes are decided by finance staff. A full refund cancels the booking; a partial refund completes it. | Predictable outcomes and one decision point | Policy wording needs legal review |
| D-013 | Fees come from a versioned schedule and are frozen into the booking at selection | A later fee change must not alter existing bookings | — |
| D-013a | GBP only | Jurisdiction not confirmed | Multi-currency is a schema-supported, unbuilt feature |

## Security and privacy

| # | Decision | Why | Status |
|---|---|---|---|
| D-014 | Row-level security is enabled on all tables with a permissive policy for the `afterclass_app` role only. Tenant isolation is enforced in services and tested. | Strict per-tenant RLS needs a per-request database identity, which the pooled first-party auth does not yet provide | **Partly done in Phase 11:** partner read paths now run inside an organisation scope that the database enforces with restrictive policies; the app role lost DELETE and reference-data writes it never needs. Full per-user policies remain open (S-10b) |
| D-014a | Every upload is quarantined and scanned; only `clean` files are served. Production refuses to start without a real scanner (ClamAV) unless a documented synthetic-data override is set | Untrusted files must never be served before validation | Verified on staging with a real ClamAV daemon, including an outage |
| D-014b | The client address for rate limiting is read `TRUSTED_PROXY_HOPS` entries from the right of `X-Forwarded-For` | The left-most entry is chosen by the caller | Must match the real proxy chain in each environment |
| D-014c | Staging sits behind an extra web-server password; `/api/` is exempt and relies on its own authentication | Keeps casual visitors and crawlers out while the mobile app can still reach the API | API authentication verified from outside (19 endpoints) |
| D-014d | An automation event counts as delivered only on HTTP 2xx **with** `{"received": true}` | n8n answers 200 with an empty body when a workflow fails early | Receivers other than the supplied template must return that body |
| D-015 | Registration is enumeration-safe and does not sign the user in; email must be verified before marketplace actions | Prevents account probing and unverified activity | — |
| D-016 | Date of birth is used to check age at registration and is not stored; only the confirmation and method (`self_declared_dob`) are kept | Data minimisation | Stronger age assurance is a policy decision |
| D-017 | Staff are separate accounts, MFA is mandatory, sessions are short, staff cannot use the mobile client, and there are no demo shortcuts that bypass MFA | "Never weaken production authentication for demo convenience" | Demo TOTP secrets are written to `.data/dev-credentials.json`, which is git-ignored |
| D-018 | Objects outside the caller's scope return NOT_FOUND | Prevents identifier probing | — |
| D-019 | Partner learners are pseudonymous references; partners never see other organisations' data | Minimises personal data held about third parties | — |

## Product

| # | Decision | Why | Status |
|---|---|---|---|
| D-020 | ~~Every member account has the student capability; talent and partner are added capabilities~~ **Superseded by D-044.** | Matched the UX document's role switcher | Replaced on 12 December 2026 |
| D-021 | Requests and proposals are moderated by a human before publication (`marketplace.proposal_moderation = manual`) | Integrity is the core risk | Proposal moderation can be relaxed by setting |
| D-022 | Integrity screening is deterministic and rule-based. It warns the author and prioritises the review queue; it never rejects on its own. | Explainable, testable, and no user text leaves the system | Rules need tuning with real data |
| D-023 | "Assist" features (match suggestions, classification, ops digest) are rule-based. No LLM is called. | No privacy basis, vendor or budget has been approved for sending user content to a model | **Owner decision needed** to add an LLM |
| D-024 | Messaging is near-real-time by polling (about 5 seconds) | Simple and reliable on every host | Replace with SSE/WebSocket when volume justifies it |
| D-025 | Push notifications are implemented through Expo's service behind `EXPO_PUSH_ENABLED`, off by default | Needs real devices and credentials to verify | Untested end to end |
| D-026 | Legal and policy pages are draft templates and say so on the page | Not legal advice | **Owner decision needed:** legal review |
| D-027 | Learn, Careers, Student Life and Plus are not built; navigation and schema leave room | Brief: first four pillars first | — |

## Brand

| # | Decision | Why | Consequence |
|---|---|---|---|
| D-040 | **Aurora theme.** On 12 December 2026 the owner replaced the original light brand palette with a dark theme taken from a northern-lights photograph, across the website and the mobile app. The palette changed at token level, so every screen follows. The earlier "no gradients" rule is relaxed for one thing only: a soft aurora glow behind the top of each web page. | Owner preference; the original brief's palette is superseded by this later instruction | Token names are kept as role slots (see the header of `packages/design-tokens/src/index.ts`). All pairings re-checked: token contrast test, axe scan with 0 violations. Print stays dark-on-white. Still to do: app icons and splash artwork are placeholders in the old colours; the mobile app has no gradient backdrop; a light-mode alternative does not exist. |
| D-041 | **Glass theme (trial).** The owner found the Aurora theme too dark and asked for a light, vibrant green glassmorphism look with at least half of the website's sections in motion. Tokens moved to a light palette; web surfaces became frosted glass; the dark sections became deep green bands with drifting light; motion added (scroll reveal, animated bands, button sheen, card lift, pointer spotlight, floating hero cards, a scrolling subjects strip). Supersedes D-040's palette and its "flat surfaces" rule. | Owner preference after seeing Aurora | Contrast re-verified (token test; axe 0 violations). Motion is off under reduced-motion. Mobile has the palette but no glass or motion. Reverting is a token and stylesheet change (git history). |
| D-042 | **AfterClass Solutions: beyond tutoring.** At the owner's request the offer widens from learning support to end-to-end project work by the same verified specialists: websites, apps and SaaS; data, AI and analytics; cybersecurity; research and analysis; business, finance and project management; 3D, design and media; plus team training. New `/solutions` page, homepage section and navigation. Enquiries go through the contact form ("Start a project"). | Broaden the market beyond students | **Boundaries kept:** no project that is, or is part of, a student's assessed work (stated on the page; contact form screening applies). **Example projects are labelled illustrative,** not presented as past client work — the owner asked for invented past projects; that was declined because it would mislead customers and breach advertising rules. **Not built:** marketplace support for project work (quotes, milestones, contracts, project payments) — the existing request flow is for learning support only. |
| D-043 | **Project board.** Customers post what they need in plain words (one box, optional area and budget), like a social post. Verified specialists browse the board and message the poster; each specialist gets one private thread per post. Conversations can now start from a project post as well as a proposal. The Solutions page drops all tutoring copy, leads with "Post your problem. Verified experts build the solution." and shows an animated demo of the flow. | Owner request: make asking for help as easy as posting on Twitter/Reddit/Upwork | **Kept:** email-verified posters, rate limits, integrity screening (assessed-work requests are held for a moderator and never shown), only approved specialists can message, blocks respected, reports and moderation reuse the existing queue, threads private to their two people. **Not built:** quotes, contracts, milestones and payments for projects — deals are agreed in messages for now; mobile app screens for the board. |
| D-044 | **Separate client and expert accounts, Upwork-style.** An account is either a client (hires: requests, project posts, organisations) or an expert (works: profile, opportunities, proposals, replies to client posts), never both. Sign-in has two doors ("I'm a client" / "I'm an expert"); the wrong door says which one to use, and only after a correct password. No role switcher; the client and expert areas redirect the other type away. Existing expert accounts lost the unused client side (none had hiring history). **Also: opportunities are open ground** — every verified expert sees every open client post and learning request from every area, and may propose on any subject; proposals are still moderated and clients still see which skills are verified. Client posts are the default Opportunities tab and lead the expert dashboard. | Owner request: a clear bridge from client posts to experts, and separate profiles like Upwork | Supersedes D-020. Someone who wants to do both needs two email addresses. The mobile app still signs in without choosing a door and still shows a workspace list built from the same rules. |

## Process

| # | Decision |
|---|---|
| D-030 | Synthetic demo data only, created through the real services so it obeys every rule. |
| D-031 | No domains registered, services purchased, apps published or infrastructure deployed. |
| D-032 | Git repository initialised without commits; committing is left to the owner. |
| D-033 | Migrations were edited in place during initial development because nothing has been deployed. After first deployment they are immutable. |
