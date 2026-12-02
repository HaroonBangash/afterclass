# n8n workflow testing report

Date: 2–3 December 2026. Environment: a disposable n8n 2.1.4 container on the development
machine, the local AfterClass app, synthetic data only. No real email, chat or CRM
credentials were connected; every outbound branch ends in a placeholder node.

## What was executed

### 1. Event router (`01-event-router.json`) — executed inside n8n

`node automations/n8n/validate-local.mjs` sends events to the live webhook.

| Check | Result |
|---|---|
| Valid signed event | Accepted, `200 {"received": true}` |
| Same event sent again | Acknowledged and marked duplicate; not routed a second time |
| Unsigned event | Refused, `401` "Missing or malformed signature" |
| Signed with the wrong secret | Refused, `401` "Signature mismatch" |
| Body altered after signing | Refused, `401` "Signature mismatch" |
| Timestamp 10 minutes old | Refused, `401` "Signature timestamp outside tolerance" |
| Seven event types (account, request, reminder, completion, dispute, payment, weekly metrics) | Each accepted and routed |

13 of 13 checks pass.

### 2. Real delivery from the application outbox — executed

The background dispatcher delivered the queued events of a freshly seeded database to n8n.

| Step | Result |
|---|---|
| n8n running | 10 of 10 delivered |
| n8n stopped | 5 attempts failed, events kept, `attempts` incremented, backoff scheduled, nothing lost |
| n8n restarted (backoff fast-forwarded) | Remaining 121 delivered; outbox: 131 delivered, 0 waiting, 0 dead-lettered |

Exponential backoff with jitter, the dead-letter limit and audited replay are covered by
the automated tests in `packages/server/test/api.test.ts`.

### 3. Inbound automation API — executed

With a scoped key: weekly metrics, queue depths, community summary, retention candidates,
partner engagement, reminders due and the error report endpoint all returned `200` with
aggregate data. Without a key: `401`. With a wrong key: `401`. The automation key on a
staff/finance route: `401`. After revoking the key: `401`.

### 4. Scheduled workflows (`02`, `03`) and error monitor (`04`) — NOT executed inside n8n

They import and activate, and the endpoints they call were verified with the same key
(above). n8n 2.x does not run schedule-triggered workflows from its command line, and a
headless manual run could not be confirmed. **Open the two workflows in the n8n editor and
press "Execute workflow" once** to finish this check. `04` runs only when another workflow
fails; its single HTTP call (`POST /automation/errors`) was verified directly.

## Defects found and fixed

| # | Severity | Defect | Fix |
|---|---|---|---|
| A-01 | P1 | When signature verification failed, the router threw; n8n then answered **`200` with an empty body**. The event was correctly not processed, but the application saw success and marked it delivered. A wrong secret or clock drift would have silently discarded every event. | The router now answers `401` with a reason. The application only marks an event delivered on a 2xx **with** `{"received": true}`; anything else is retried and eventually dead-lettered. |
| A-02 | P2 | n8n 2.x does not activate workflows imported by CLI, so the documented import route left the webhook unregistered. | `automations/n8n/setup-local.mjs` loads and activates through the n8n API for local use; the README says to import through the editor on a real instance. |

## Guarantees checked

- **Automation cannot decide.** There is no automation endpoint that approves, pays, refunds, suspends, verifies or moderates; a valid automation key is refused on staff routes.
- **No database credentials** are given to n8n.
- **Payloads** carry identifiers and aggregates only.

## Open items

| # | Severity | Item |
|---|---|---|
| A-03 | P2 | `GET /automation/retention/candidates` returns names and email addresses of members who consented to marketing. It is consent-gated, but sending contact details to n8n needs sign-off in the data-protection review. |
| A-04 | P2 | Duplicate detection in the router remembers the last 2,000 event ids in workflow static data. Fine for a pilot; use a datastore for volume. |
| A-05 | P2 | Workflows `02` and `03` need one manual execution in the editor (above). |
| A-06 | P3 | Placeholder branches must be connected to real channels with the owner's credentials. |

## Setting up n8n for real

Required on the n8n host: `AFTERCLASS_AUTOMATION_SIGNING_SECRET` (same value as the app's
`AUTOMATION_SIGNING_SECRET`), `AFTERCLASS_API_BASE_URL`, `AFTERCLASS_AUTOMATION_API_KEY`
(created by an admin in the ops console, narrowest scopes), `NODE_FUNCTION_ALLOW_BUILTIN=crypto`
and `N8N_BLOCK_ENV_ACCESS_IN_NODE=false`. Then set the app's `AUTOMATION_WEBHOOK_URL` to
the router's production webhook URL. See `automations/README.md`.
