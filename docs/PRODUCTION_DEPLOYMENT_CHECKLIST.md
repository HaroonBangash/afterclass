# Production deployment checklist

For creating the first production environment and for every release after it. Nothing here
has been done yet: **no production environment exists.** Background and rationale:
`INFRASTRUCTURE.md`. Do not start until the founder has made the decisions in
`FOUNDER_ACTIONS.md` section A.

Rule for the whole checklist: **payments stay simulated** (`PAYMENTS_PROVIDER=simulated`)
until a provider is approved in writing.

## A. Accounts and decisions (founder)

- [ ] Hosting provider and region chosen; billing owner named.
- [ ] Production domain registered or chosen; DNS access confirmed.
- [ ] Transactional email provider account.
- [ ] Private object storage (S3-compatible) account.
- [ ] Error tracking account; uptime monitoring account.
- [ ] Who may access production (named people only) and who is on call.

## B. Build the environment (engineering)

**Server and network**
- [ ] Dedicated server or container service — not shared with other websites. Minimum 2 vCPU / 4 GB plus 2 GB for ClamAV.
- [ ] Firewall: only 80/443 public; SSH by key only, restricted source addresses; no database port exposed.
- [ ] Automatic security updates; time synchronisation on.
- [ ] TLS certificate with auto-renewal; HTTP redirects to HTTPS.

**Database**
- [ ] Managed PostgreSQL 17 with daily automated backups and point-in-time recovery.
- [ ] Owner role used only by the migration step; application uses `afterclass_app` with a strong generated password (`AFTERCLASS_APP_DB_PASSWORD` at migrate time).
- [ ] Connections require TLS; database reachable only from the app network.
- [ ] `npm run db:migrate` applied; **never** `db:seed` or `db:reset`.

**Application configuration** (`.env.example` lists every variable)
- [ ] `AFTERCLASS_ENV=production`, `APP_URL=https://<domain>`.
- [ ] Fresh secrets generated on the server: `APP_ENCRYPTION_KEY`, `IP_HASH_SALT`, `AUTOMATION_SIGNING_SECRET`, `SIMULATED_PAYMENTS_WEBHOOK_SECRET`. Not reused from staging.
- [ ] `MAIL_ADAPTER=smtp`, `SMTP_URL`, `MAIL_FROM`, `SUPPORT_EMAIL` on the real domain; SPF, DKIM and DMARC published and passing.
- [ ] `STORAGE_ADAPTER=s3` with a private bucket, versioning on, public access blocked.
- [ ] `FILE_SCANNER=clamav`, `CLAMAV_HOST` set; **no** `FILE_SCANNER_ACCEPT_RISK`.
- [ ] `TRUSTED_PROXY_HOPS` equals the real number of proxies in front of the app.
- [ ] `PAYMENTS_PROVIDER=simulated`.
- [ ] Secrets stored in the platform's secret store or a root-only file; not in the repository, images or logs.

**Edge**
- [ ] Reverse proxy sets (not appends blindly) `X-Forwarded-For`, and sets `X-Forwarded-Proto` and `Host`.
- [ ] Request body limit 12 MB.
- [ ] Rate limiting at the edge for `/login`, `/register`, `/api/v1/auth/*`.
- [ ] `/dev/*` not reachable; the simulated checkout clearly labelled (it is, by default).

**Operations**
- [ ] Worker process running and supervised (events, reminders, expiry, file rescans).
- [ ] Error tracker wired into web and worker; release version tagged.
- [ ] External uptime check on `/api/v1/health` alerting a real phone.
- [ ] Logs shipped to a searchable store, 30-day retention, no secrets or message bodies in logs.
- [ ] Backups copied off the server; `restore-test` scheduled weekly with an alert on failure.
- [ ] First staff account created with `npm run staff:create`; that person enrols MFA; no shared accounts.

## C. Verify before inviting anyone

- [ ] `node deploy/staging/verify-remote.mjs` against production with production test accounts: all pass (edge headers, API authentication, isolation, upload scanning with a real infected-archive test file).
- [ ] Scanner outage drill: stop ClamAV → uploads held, not served → start → released.
- [ ] Database permission drill as `afterclass_app`: ledger, audit and schema changes refused.
- [ ] Browser smoke for each role; one simulated payment end to end.
- [ ] Restore the latest backup into a throwaway database: counts match, ledger balanced.
- [ ] `release.sh --rollback` rehearsed.
- [ ] Email received in a real inbox (verification, password reset) and not marked as spam.
- [ ] Approved legal pages live; draft banners removed only for approved text.
- [ ] No demo accounts, no demo password, no synthetic data in production.

## D. Every release

- [ ] Unit/integration and browser suites green on the commit being released.
- [ ] Migrations reviewed: additive, no drop or rename of something the running code uses.
- [ ] Released to staging; staging verification and smoke scripts green.
- [ ] Backup taken (the release script does this) and its checksum recorded.
- [ ] Release in a quiet period; watch the error tracker and health for 30 minutes.
- [ ] If the health check fails or errors spike: `release.sh --rollback`, then investigate.
- [ ] Note the release in `DEVELOPMENT_PROGRESS.md`.

## E. Before any real money (separate project — not part of the beta)

- [ ] Payment provider, business jurisdiction and payout countries approved by the founder with professional advice.
- [ ] Regulatory position on holding or routing client money confirmed in writing.
- [ ] Provider adapter implemented behind the existing `PaymentProvider` port; provider-hosted onboarding for payouts; webhook signature verification; idempotency.
- [ ] Reconciliation against the real provider; finance procedures; refund and chargeback handling rehearsed in the provider's test mode.
- [ ] Tax treatment decided and implemented.
- [ ] Independent review of the payment integration.

## F. Before the mobile app reaches users (separate track)

- [ ] Device checklist in `MOBILE_TESTING.md` passed on at least one Android phone and one iPhone.
- [ ] Apple and Google developer accounts; EAS project id; real icons and store assets.
- [ ] `EXPO_PUBLIC_API_URL` set to production; universal/app links configured for the production domain.
- [ ] Push credentials configured and a notification received on a device.
- [ ] Internal testing track only (TestFlight / Play internal testing) — no public store listing without the founder's authorisation.
