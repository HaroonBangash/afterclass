# Founder action checklist

Things only you can do or decide. Engineering cannot close these, and most of the remaining
path to a beta runs through them. Ordered by how much they unblock.

## A. This week — unblock the engineering path

- [ ] **Run the mobile app on your phone (30 minutes).** Follow "Device test checklist" in `MOBILE_TESTING.md` with Expo Go. Send back the pass/fail list and screenshots of anything wrong. This is the single biggest unknown left in the product.
- [ ] **Decide where production will live.** A dedicated server or container service (not the VPS that hosts your other sites), a managed PostgreSQL database, private object storage, a transactional email provider. Tell engineering the provider and region; budget is modest at beta scale.
- [ ] **Choose the production domain** and confirm who controls its DNS.
- [ ] **Open accounts for error tracking and uptime monitoring** (any mainstream provider) and share access.
- [ ] **Open n8n once and press "Execute workflow"** on workflows 02 and 03 (or say automation is not needed for the beta, which is fine).

## B. Start now — these take weeks of elapsed time

- [ ] **Engage a lawyer** to review the Terms, Privacy Policy, Academic Integrity Policy, Community Guidelines and refund/dispute rules. The current pages are drafts with open items listed on each page (contracting entity, governing law, liability, retention).
- [ ] **Agree a data-retention schedule** with a data-protection adviser: how long accounts, messages, verification evidence, financial records and audit logs are kept. Engineering then implements the deletion jobs (2–3 days).
- [ ] **Confirm the data-protection basics:** who the data controller is, the lawful bases, whether a DPIA is needed, processor agreements for hosting and email, and the breach-notification deadline that applies to you.
- [ ] **Commission an independent penetration test** of the deployed site, API and staff console (after production exists; book the slot now).
- [ ] **Decide how you will verify experts in practice:** what evidence is acceptable, who checks it, how long it may take.
- [ ] **Recruit and brief the people behind the console:** at least one moderator, one verifier, one support contact and one finance approver (one person can hold more than one role in a small pilot, but not all decisions should rest with one person). Write down their working hours and what happens out of hours.

## C. Decisions about the beta itself

- [ ] **Confirm the beta is "simulated payments only."** Decide what that means for participants: free pilot sessions, or sessions settled outside the platform by explicit agreement. Do not let the platform appear to take real payment.
- [ ] **Pick the pilot community and size** (recommended: one university community, 20–50 students, 5–10 vetted specialists, optionally one partner organisation).
- [ ] **Agree what success looks like:** for example requests posted, proposals per request, sessions completed, reported integrity concerns, support load.
- [ ] **Accept or reject two engineering risks in writing** (see `ISSUE_REGISTER.md`):
  - S-10b — full per-user database row security is not in place; isolation is enforced and tested in the application, and pinned in the database for partner reads. Acceptable for a small pilot in engineering's view; 1–2 weeks to complete otherwise.
  - S-19 — the automation "retention candidates" endpoint sends names and emails of members who opted in to marketing to n8n. Leave it unused until the data-protection review, or approve it.
- [ ] **Accessibility position:** agree that no conformance claim is made for the beta, and arrange testing with screen-reader users before public launch.

## D. Before any real money (not needed for the beta)

- [ ] Choose the payment provider.
- [ ] Confirm the business jurisdiction and the countries you will pay experts in.
- [ ] Get written advice on whether routing payments through the platform is a regulated activity where you operate, and on tax treatment of fees.
- [ ] Only then authorise engineering to build the real provider integration.

## E. Before a public launch (not needed for the beta)

- [ ] Trademark clearance for "AfterClass" in your markets.
- [ ] Apple Developer and Google Play accounts; decide who owns them.
- [ ] Real app icons, store listings and screenshots.
- [ ] Insurance and any sector-specific registrations your adviser recommends.

## F. Housekeeping

- [ ] **Staging credentials** are in `D:\Afterclass\.data\staging-credentials.txt` on your computer only (site password, demo password, staff codes, mail inbox). Keep the file private; ask for the passwords to be rotated if it is ever shared.
- [ ] **Turn on "Private contributions"** on your GitHub profile if you want this work to show on your contribution graph for visitors.
- [ ] **Do not put real people's data on staging.** It shares a server with your other websites.

## What you do not need to do

Nothing in the code is waiting on you to continue hardening: the open engineering items
(P2 and below) can proceed in parallel with everything above.
