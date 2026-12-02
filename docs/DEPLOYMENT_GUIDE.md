# Deployment guide

Nothing has been deployed. This guide describes how to run the product locally and what a
production deployment requires. **Do not deploy with real users or real money until the
"Before real users" checklist is complete.**

## 1. Local development

Requirements: Node.js 22.12+, npm 10+, Docker.

```
npm install
npm run db:up          # PostgreSQL 17 on 127.0.0.1:54329
npm run db:migrate
npm run db:seed        # synthetic demo data; see supabase/seed/README.md
npm run dev            # http://localhost:3000
npm run dev:worker     # second terminal: outbox, reminders, expiry, notification email
```

- No `.env` file is needed locally. See `.env.example` for overrides.
- Outgoing email is captured at http://localhost:3000/dev/mailbox (development only).
- Payments use the simulated provider's hosted page at `/sandbox/checkout/…`.
- Staff console: http://localhost:3000/ops (sign in, then enter a TOTP code from `npm run dev:totp -- <email>`).
- Optional: `docker compose --profile mail up -d` (Mailpit) and `--profile automation up -d` (n8n).
- Mobile: `npm run dev:mobile`, with `EXPO_PUBLIC_API_URL` pointing at an address the device can reach. See `apps/mobile/README.md`.

## 1a. Staging on a single VPS

A ready-made Docker stack is in `deploy/staging/` — see `deploy/staging/README.md`.

## 2. Components to host

| Component | What it is | Notes |
|---|---|---|
| Web app | Next.js 16 server (`npm run build`, `npm run start`) | Any Node host or container platform. Serves the site, workspaces, ops console and `/api/v1`. |
| Worker | `npm run worker -w @afterclass/server` | One long-running process (or a scheduled job calling the same tick). Required: without it events, reminders and expiries do not run. |
| PostgreSQL 17 | Managed Postgres (Supabase, RDS, Neon, …) | Daily backups and point-in-time recovery. |
| File storage | Private uploads | The built-in adapter writes to local disk: single-instance only. Use object storage in production (adapter to be written). |
| SMTP | Transactional email | Required in production. |
| n8n (optional) | Automation | See `automations/README.md`. |

## 3. Production configuration

Set `AFTERCLASS_ENV=production` (or `NODE_ENV=production`). The server refuses to start if
a required secret is missing, is a development default, mail is not SMTP, or `APP_URL` is not HTTPS.

Required: `APP_URL`, `DATABASE_URL`, `APP_ENCRYPTION_KEY`, `IP_HASH_SALT`,
`AUTOMATION_SIGNING_SECRET`, `SIMULATED_PAYMENTS_WEBHOOK_SECRET`, `MAIL_ADAPTER=smtp`,
`SMTP_URL`, `MAIL_FROM`, `SUPPORT_EMAIL`. Full list in `.env.example`.

### Database

1. Create the database and an owner role.
2. Run migrations **as the owner**, from a deploy step, with a strong password for the runtime role:
   `DATABASE_OWNER_URL=… AFTERCLASS_APP_DB_PASSWORD=… npm run db:migrate`
3. Give the web app and worker **only** `DATABASE_URL` for the `afterclass_app` role. That
   role cannot alter schema, cannot update or delete ledger/audit rows, and cannot bypass the guards.
4. Never run `db:seed` or `db:reset` in production. `db:reset` refuses non-local hosts.

### First staff account

```
npm run staff:create -- you@yourdomain "Your Name" admin
```

This emails a single-use invitation. The person sets a password and enrols MFA before
they can open the console. There is no default administrator.

### HTTP

- Terminate TLS in front of the app and forward `x-forwarded-for` / `x-forwarded-proto` from a trusted proxy only.
- Security headers and a Content-Security-Policy are set in `apps/web/next.config.ts`.
- Session cookies are HttpOnly, SameSite=Lax and Secure in production.

## 4. Mobile

`apps/mobile` is Expo source. No native build has been produced and nothing has been
submitted to any store. To build: create an Expo/EAS project, set the bundle identifiers
and EAS `projectId`, replace the placeholder icons, set `EXPO_PUBLIC_API_URL` to the
production API, then `eas build`. Store listings, privacy labels, universal links and push
credentials all require the owner's developer accounts.

## 5. Before real users — production readiness checklist

Blocking:

- [ ] **Payment provider chosen and integrated** behind the `PaymentProvider` port, with the business jurisdiction, payout countries and regulatory position confirmed by a qualified adviser (D-009, D-010). The simulated provider must not be reachable in production.
- [ ] **Legal review** of Terms, Privacy, Academic Integrity, Community Guidelines and refund policy; replace the draft templates and bump policy versions (D-026).
- [ ] **Data protection**: controller details, lawful bases, retention schedule, processor agreements, DPIA, age-assurance position.
- [ ] **Object storage + antivirus scanning** for uploads (D-008).
- [ ] **Per-tenant row-level security** (D-014), or an explicit, recorded acceptance of the risk.
- [ ] **Independent security review / penetration test.**
- [ ] **Accessibility audit** by a specialist with assistive-technology users (automated and structural checks only so far).
- [ ] Backups restored in a test; monitoring, error tracking and alerting in place; worker supervised.
- [ ] Real email domain with SPF/DKIM/DMARC.
- [ ] Load test of the critical paths.
- [ ] Staff recruited and trained for moderation, verification, finance and support, with documented procedures.

Important, not blocking a closed pilot:

- [ ] Real-time messaging transport (currently polling).
- [ ] Push notifications verified on devices.
- [ ] Native builds tested on physical iOS and Android devices.
- [ ] Rate-limit thresholds tuned; CAPTCHA or equivalent on public forms if abused.
- [ ] Rule tuning for integrity screening using real moderation outcomes.

## 6. Rollback and data safety

- Migrations are forward-only. Roll back by deploying the previous application version;
  write a new migration to reverse a schema change.
- The ledger, audit log and state history cannot be edited. Corrections are new entries.
- Take a database snapshot before every migration in production.
