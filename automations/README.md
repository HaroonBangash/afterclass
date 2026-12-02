# Automation (n8n)

AfterClass publishes **signed domain events** to an n8n webhook and exposes a small set of
**read-only, scoped** endpoints that workflows may call. Automation can notify, remind,
report and escalate. It cannot move money, change permissions, moderate content, approve
verification or resolve disputes — there are no endpoints for it to do so, and it never
receives database credentials.

## Templates

Import the JSON files from `automations/n8n/` **through the n8n editor** and activate them there. (n8n 2.x does not activate workflows imported with the CLI. For a disposable local instance, `node automations/n8n/setup-local.mjs` loads and activates them through the API, and `validate-local.mjs` sends test events.) Test results: `docs/N8N_VALIDATION.md`.

| File | Purpose |
|---|---|
| `01-event-router.json` | Webhook → verify HMAC signature → de-duplicate by `event_id` → acknowledge → route by event type to labelled placeholder branches |
| `02-weekly-management-report.json` | Weekly schedule → read scorecard and queue depths → assemble report |
| `03-escalation-retention-partner-engagement.json` | Scheduled checks for ageing queues, retention candidates and partner engagement |
| `04-error-monitor.json` | Error trigger → report the failure back to AfterClass |

The branches end in **placeholder nodes** ("send email", "post to chat"). Connect them to
your own email/chat credentials; none are included. The event router has been executed end
to end against a local AfterClass instance; the scheduled workflows have not (see the report).

## Setup

1. Start n8n: `docker compose --profile automation up -d` (http://localhost:5678).
2. Give n8n these environment variables (the compose file sets the first two for local use):
   - `AFTERCLASS_AUTOMATION_SIGNING_SECRET` — same value as the app's `AUTOMATION_SIGNING_SECRET`
   - `AFTERCLASS_API_BASE_URL` — e.g. `http://host.docker.internal:3000/api/v1`
   - `AFTERCLASS_AUTOMATION_API_KEY` — a key created in the ops console (Automation page) by an admin
   - `NODE_FUNCTION_ALLOW_BUILTIN=crypto` — the signature check uses Node's `crypto`
   - `N8N_BLOCK_ENV_ACCESS_IN_NODE=false` — the workflows read the values above from the environment
3. Import the four files and activate `01-event-router`.
4. Set the app's `AUTOMATION_WEBHOOK_URL` to the router's production webhook URL and run
   the worker (`npm run dev:worker`). Events queue in the outbox until the URL is set.

## Event delivery contract

- `POST` JSON envelope: `event_id`, `schema_version`, `event_type`, `aggregate_type`,
  `aggregate_id`, `occurred_at`, `correlation_id`, `payload`.
- Headers: `x-afterclass-event-id`, `x-afterclass-timestamp`, `x-afterclass-signature`
  (`t=<unix seconds>,v1=<hex HMAC-SHA256(secret, t + "." + rawBody)>`).
- Delivery is **at least once**. Consumers must de-duplicate on `event_id` (the router does)
  and should reject timestamps older than a few minutes.
- The receiver acknowledges with HTTP 2xx **and** the JSON body `{"received": true}`. Anything
  else — a non-2xx, or a 2xx without that body (which is what n8n sends when a workflow fails
  before its respond node) — is retried with exponential backoff and jitter. After the retry
  budget the event is dead-lettered and visible in the ops console, where an admin can replay
  it (audited).
- The router answers `401 {"received": false, "error": …}` for a missing, wrong or stale signature.
- Payloads carry identifiers and aggregate facts only — never message bodies, file
  contents, learner identifiers, evidence or raw request text.

The event types and payload shapes are defined in `packages/core/src/events.ts`:
account, talent and partner lifecycle; request and proposal moderation; booking lifecycle
and session reminders; payments, refunds, payouts and finance exceptions; disputes and
cases; community reports; support tickets; reviews; weekly metrics.

## Inbound API for workflows

`Authorization: Bearer ack_…` — keys are shown once, stored hashed, scoped and revocable.

| Endpoint | Scope |
|---|---|
| `GET /automation/metrics/weekly` | `metrics:read` |
| `GET /automation/queues` | `queues:read` |
| `GET /automation/reminders/due?hours=24` | `reminders:read` |
| `GET /automation/community/summary` | `community:read` |
| `GET /automation/partners/engagement` | `partners:read` |
| `GET /automation/retention/candidates` | `retention:read` |
| `GET /automation/events/:id` | `events:read` |
| `POST /automation/errors` | `errors:write` |

All responses are aggregates or identifiers. Give each workflow the narrowest scopes it needs.

## Rules for anyone adding a workflow

- Never give n8n a database connection string.
- Never add an endpoint that lets automation approve, pay, suspend, refund or decide.
- Do not send user content to third-party AI services; no privacy basis exists for it (D-023).
- Keep secrets in n8n credentials or environment variables, never in workflow JSON.
