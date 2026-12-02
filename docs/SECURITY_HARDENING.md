# Security hardening report (Phase 11)

Date: 2 December 2026. Scope: the code in this repository. The review read the actual source
(authentication, sessions, permissions, the 157-route API, database grants and policies, file
handling, webhooks, headers) rather than relying on earlier documentation.

This is an internal engineering review. **It is not a penetration test** and does not replace
one. What still needs independent testing is listed in section 6.

Severity: **P0** release blocker or critical · **P1** fix before commercial beta ·
**P2** improve after initial validation · **P3** future enhancement.

## 1. Summary

- No P0 vulnerability was found in the application code.
- Nine weaknesses were fixed in this phase, each with a regression test.
- Uploads now pass through quarantine and a malware-scan step before they can be served.
  The pipeline is built and tested; **a real scanner (ClamAV) still has to be deployed and
  proven against a live daemon** before real users upload files (P1, open).
- The database now enforces organisation isolation on partner reads and the application role
  has fewer privileges. Full per-user row-level security is **not** in place; see section 4.
- Automated tests: 216 passing (188 existing + 28 new security tests). Type-check passes in all
  six workspaces.

## 2. Findings

| # | Area | Finding | Sev. | Status |
|---|---|---|---|---|
| S-01 | Rate limiting | The client address was read from the **first** `X-Forwarded-For` entry, which the caller controls. Behind a proxy that appends (Caddy, most load balancers) anyone could rotate a fake address and bypass every per-address limit (sign-in, registration, password reset). | P1 | **Fixed.** Address is read `TRUSTED_PROXY_HOPS` entries from the right and must parse as an IP. |
| S-02 | Uploads | Files were served after a structural check only; there was no quarantine and no malware scan. | P1 | **Fixed in code** (quarantine, scan status, scanner port, ClamAV adapter, worker retry). **Open operationally:** deploy ClamAV and run it against a real daemon. |
| S-03 | CSRF | A cross-site form could post an attacker's credentials to `/api/v1/auth/login` and leave the visitor's browser signed in to the attacker's account (login CSRF). | P2 | **Fixed.** Cookie-setting sign-ins must be same-origin. |
| S-04 | Stored XSS | Verification evidence links accepted any URL scheme (`javascript:`, `data:`) and are rendered as links in the staff console. React blocks `javascript:` links at render time, so this was not exploitable in practice, but nothing server-side stopped it. | P2 | **Fixed.** Only `http(s)` addresses are stored. |
| S-05 | Denial of service | The upload endpoint parsed the whole multipart body before checking size. | P2 | **Fixed** for bodies that declare a size. Streams without a declared size rely on the proxy's body limit (required, see 5). |
| S-06 | Abuse | Anyone could flood the finance exceptions queue by posting unsigned requests to the payment webhook (each rejection created an exception). | P2 | **Fixed.** Rejections are still refused with 403 but recorded at most 20 times an hour. |
| S-07 | Abuse | Re-submitting the registration form for an existing member's email sent them a notice every time (email bombing, limited only by the per-address cap that S-01 made bypassable). | P2 | **Fixed.** At most 2 notices per address per day. |
| S-08 | Brute force | Password re-checks on "delete account" and "turn off two-step verification" were not throttled; single-use link endpoints had no attempt limit. | P2 | **Fixed.** 6 password checks per 15 minutes; 30 failed link attempts per address per 15 minutes. |
| S-09 | Audit | Failed sign-ins were throttled but not recorded. | P2 | **Fixed.** `session.login_failed` is written for existing accounts. |
| S-10 | Database | Row-level security was enabled with a single allow-everything policy, so the database gave no tenant isolation of its own. | P1 | **Mitigated.** Partner reads are pinned to one organisation at database level; grants tightened. Full per-user RLS remains open (section 4). |
| S-11 | Database | The application role could `DELETE` from 21 tables it never deletes from (posts, comments, files, tokens, settings …) and write to reference data. | P2 | **Fixed** in a new migration. |
| S-12 | Database | Nothing stopped the app being pointed at the owner (superuser) connection by mistake. | P2 | **Fixed.** In production the health check and worker fail if the role is privileged or owns the schema. |
| S-13 | Crypto hygiene | Download-link signatures used the master encryption key directly. | P3 | **Fixed.** A derived, purpose-specific key is used. |
| S-14 | Headers | No `Cross-Origin-Opener-Policy` / `Cross-Origin-Resource-Policy`. | P3 | **Fixed.** |
| S-15 | Headers | The Content-Security-Policy allows inline scripts (`'unsafe-inline'`), because Next.js inlines its bootstrap scripts. This weakens CSP as a second line of defence against XSS. | P2 | **Open.** Needs per-request nonces, which conflicts with the static shells used for performance. Decide after beta. |
| S-16 | Sessions | Member sessions last 30 days with no idle timeout; the session token is not rotated when the second factor is passed. Staff sessions last 12 hours. | P2 | **Open.** Acceptable for a controlled beta; revisit with real usage. |
| S-17 | Abuse | Public read endpoints (search, catalogue) and the contact form have no edge rate limit or CAPTCHA. | P2 | **Open.** Add proxy-level rate limiting before public launch. |
| S-18 | Data retention | Only expired sessions and rate-limit counters are pruned. There is no retention schedule for messages, notifications, expired single-use tokens (stored hashed), delivered events or audit data. | P1 | **Open.** Needs the retention periods from legal review before it can be built. |
| S-19 | Privacy | The automation endpoint `retention/candidates` returns first names and email addresses of consenting members to n8n. Scoped and key-protected, but it is personal data leaving the application. | P2 | **Open.** Confirm with the data-protection review; n8n must be treated as a processor. |
| S-20 | Dependencies | `npm audit`: 3 moderate advisories, all `minimatch` inside `@expo/fingerprint` (Expo's build tooling). Not part of the server or the shipped web app. The offered fix downgrades Expo by six major versions. | P3 | **Open.** Re-check on the next Expo release. |
| S-21 | Simulated payments | The simulated checkout page completes a payment for anyone holding the checkout reference. Correct for a sandbox; must never be reachable in production. | P0 for production, n/a for beta without real money | **By design.** Blocked on the payment-provider decision (D-009). |
| S-22 | Configuration | With `TRUSTED_PROXY_HOPS=0` every visitor shares one per-address bucket, and the sign-in limit (which counts successes too) could lock everyone out. | P3 | **Documented.** Always run behind one proxy with hops = 1. |

## 3. What was reviewed and found sound

Verified by reading the code, and covered by existing tests unless noted.

- **Passwords:** scrypt (N=2^15), per-password salt, constant-time comparison, a dummy hash for unknown emails, rehash on sign-in, common-password and personal-data checks.
- **Sessions:** 256-bit random tokens stored as SHA-256; cookie is `HttpOnly`, `SameSite=Lax`, `Secure` on HTTPS; all sessions are revoked on password reset and others on password change; suspended and closed accounts are handled centrally.
- **Second factor:** TOTP secrets encrypted with AES-256-GCM, replay of a used time step refused, recovery codes hashed and single-use, staff cannot disable it or use the mobile client.
- **Enumeration:** registration, sign-in and password reset give the same answer whether or not an account exists.
- **Authorisation:** all 157 API routes and the 113 server-action functions (bar the public contact form and the sandbox provider page, which need no account) resolve the actor on the server and call a domain service that checks permissions; out-of-scope objects return 404. Three staff modules were checked function by function for a missing guard; none found.
- **Tenant isolation:** 19 integration tests cover cross-student, cross-talent and cross-organisation access.
- **SQL injection:** every query is parameterised. The only interpolated fragments are compile-time constants or placeholders; `LIKE` patterns are escaped.
- **XSS:** React escaping throughout; the two uses of raw HTML are static JSON-LD with `<` escaped; user-supplied links are `https` only and open with `noopener`.
- **CSRF:** cookie-authenticated unsafe API requests must be same-origin; server actions have Next.js's built-in origin check; bearer tokens are not ambient.
- **Open redirects:** `safeNext` only accepts same-site paths.
- **Webhooks:** HMAC-SHA256 over the raw body with a timestamp, verified before parsing, idempotent per event; outbound automation events are signed the same way.
- **Automation keys:** shown once, stored hashed, scoped, revocable, read-only except error reporting.
- **Audit and money:** audit log, ledger, state history, policy acceptances and fee schedules are append-only at database level (triggers and revoked grants).
- **Secrets:** production refuses to start with missing or development-default secrets; nothing secret is committed (checked before each push).
- **Error handling:** unexpected errors are logged server-side and returned without detail.

## 4. Database-level isolation: what is and is not enforced

**Enforced by the database now**

1. *Organisation pinning.* Twelve partner-workspace read functions (organisation, team, learners,
   preferred talent, overview, spending, requests, bookings, payments, invoices, conversations,
   support tickets) run inside a transaction that sets `afterclass.org_scope`. Restrictive
   row-level-security policies on `learner_refs`, `memberships`, `org_invitations`,
   `preferred_talent`, `requests`, `bookings`, `conversations`, `invoices` and
   `support_tickets` then return only that organisation's rows, even from a query with no
   `WHERE` clause, and refuse writes to another organisation's rows.
2. *Least privilege.* The application role cannot delete from tables it never deletes from,
   cannot write reference data, cannot truncate, create objects, change policies or switch role.
3. *Integrity guards* (already present): state-machine triggers, balanced journal, append-only
   history, payout-release and verification-approval guards, staff/member separation.
4. *Runtime role check.* Production refuses to run as a privileged or schema-owning role.

**Not enforced by the database**

- Student-to-student and talent-to-talent isolation, and partner *writes*, rely on the
  service layer (and its tests). There is no per-user policy.
- The scope is set by the application. It protects against application bugs (a forgotten
  filter, an over-wide join). It does **not** protect against an attacker who can run
  arbitrary SQL as the application role, who could clear the setting.
- Staff queries are unscoped by design.

**Why not full per-user RLS now:** it needs every query to run in a transaction carrying the
user's identity. Roughly half of the service layer issues single statements on the pool, so
this is a refactor of every module with a real risk of destabilising a working system just
before a beta. Recommended as a post-beta project (P2), starting with messaging and files.

In local development and the current staging stack the migration owner is a PostgreSQL
superuser (the Docker image's default). The running app and worker never receive that
connection string. A managed production database should use a non-superuser owner.

## 5. File upload pipeline

Order of checks; a file is served only after the last one:

1. Size cap (10 MB), per-account upload limit, tenant check.
2. Structural validation: type allow-list matched against leading bytes and extension;
   executables, scripts, macro-enabled Office files and PDFs with embedded actions are refused
   and never stored.
3. Bytes are written under `quarantine/`; the row is `quarantined`.
4. Scanner verdict: `clean` moves the bytes to `clean/` and records engine and time;
   `infected` deletes the bytes, records the signature and writes an audit event; no answer
   leaves the file `failed` in quarantine and the worker retries (up to 10 attempts).
5. Download needs an authorised request, a five-minute link bound to the account, a second
   authorisation check when the link is used, state `clean`, and a key outside quarantine.

The database refuses to move a file from `infected` or `rejected` to any other state, and
requires a recorded engine and time for anything marked `clean`.

**Scanners**

- `clamav` — speaks clamd's INSTREAM protocol over TCP. **Tested against a stand-in clamd
  server inside the test suite, not against a real ClamAV daemon.** Running it against a
  real daemon with the EICAR test file is an open P1 task.
- `development` — detects only the EICAR test file. It is not an antivirus engine.
  Production configuration refuses it unless `FILE_SCANNER=development` **and**
  `FILE_SCANNER_ACCEPT_RISK=synthetic-data-only` are both set. That override exists for a
  staging site holding synthetic data only and must never be used with real users.

**Storage**

- `local` — a directory, owner-only file permissions, server-generated keys validated against
  path traversal. Single instance only.
- `s3` — any S3-compatible private bucket, server-side encryption requested, objects marked
  as attachments. **Implemented and type-checked; not run against a live bucket.** The bucket
  must block public access; the application never issues public URLs.

**Deployment requirements**

- The reverse proxy must cap request bodies (12 MB is enough): native clients may stream
  uploads without declaring a size.
- ClamAV needs about 1.5 GB of memory and a volume for its signature database.

## 6. Requires independent professional testing

These cannot be signed off by the team that wrote the code:

1. **Penetration test** of the deployed staging site (web, API, staff console), including
   authentication, session handling, access control between tenants and roles, and business-logic abuse of the booking and payment flows.
2. **Mobile application assessment** once native builds exist (token storage, deep links, transport security).
3. **Infrastructure review** of the VPS and its other tenants: firewall, SSH, nginx configuration, Docker isolation, patching, backups. The staging server hosts unrelated sites; a compromise of any of them is a risk to AfterClass.
4. **Payment integration review** when a real provider is chosen (PCI scope, webhook handling, payout fraud).
5. **Data-protection review** (retention, lawful bases, processor agreements, breach process) — a legal task as much as a technical one.
6. **Malware scanning effectiveness** with real samples in a safe lab. EICAR proves the plumbing, not detection quality.
7. **Dependency and supply-chain review** as part of continuous integration (automated scanning on every change).

## 7. Tests added

`packages/server/test/security.test.ts` (28 tests): forged-address handling and a rotating
forged-hop flood; login CSRF; failed sign-in audit; password re-check and link-attempt
throttles; registration notice cap; forged-webhook cap; evidence link schemes; quarantine
(clean, infected, scanner down, worker retry, mistaken manual release, oversized upload);
ClamAV adapter (clean, found, error, silence, unreachable); storage key traversal;
production configuration refusals; organisation scope (read, write, no leakage across pooled
connections, rollback); application-role privileges; runtime role.

## 8. Operational changes required

| Item | Detail |
|---|---|
| Migrations | `20261202000100_file_quarantine.sql`, `20261202000200_tenant_scope_and_least_privilege.sql`. Forward-only; existing files stay readable. |
| New settings | `TRUSTED_PROXY_HOPS`, `FILE_SCANNER`, `CLAMAV_HOST`, `CLAMAV_PORT`, `CLAMAV_TIMEOUT_MS`, `FILE_SCANNER_ACCEPT_RISK`, `STORAGE_ADAPTER`, `S3_*`. See `.env.example`. |
| Staging | Runs in production mode, so it will **refuse to start** after this change until it has either a ClamAV service (`CLAMAV_HOST`) or the synthetic-data override. Set `TRUSTED_PROXY_HOPS=1` (one nginx in front). |
| Worker | A new `fileScans` job retries files awaiting a verdict. |


## 9. Verification on the deployed staging site (3 December 2026)

Added after the hardened build was released to staging. Evidence: `TESTING_REPORT.md` section 3.

- **Real ClamAV daemon.** A compressed archive hiding the EICAR test string was detected (`Eicar-Test-Signature`) and never became downloadable. With the daemon stopped, an upload was stored as `failed`, was not served, and the site stayed up; when the daemon returned the worker rescanned and released it. This closes the "not run against a real clamd" gap in section 5. Detection quality beyond the test file is still untested.
- **Application database role.** Connected as `afterclass_app` on staging: schema changes, ledger and audit edits or deletes, fee-schedule and transition changes, illegal state jumps, direct payout completion, self-approved verification and a one-sided journal entry were all refused. With the organisation scope set to another organisation, none of that organisation's rows were visible.
- **API behind the edge password.** The API is exempt from the browser password so the mobile app can reach it; 19 protected endpoints still return 401 without credentials, and the edge password is not accepted as an API credential.
- **Still not run:** the S3 adapter against a live bucket; an independent penetration test.
