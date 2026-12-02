# Load tests

**Never run these against staging on the shared VPS or against production.** Staging shares
a server with other live sites. Run them only against an isolated copy: a dedicated VM or
your own machine with the Docker stack from `deploy/staging/`, seeded with demo data.

These scripts have been written and syntax-checked but **not executed**: no isolated
environment sized like production exists yet. Treat the thresholds as starting targets.

## Tool

[k6](https://k6.io) (`winget install k6`, `brew install k6`, or the `grafana/k6` Docker image).

```
k6 run -e BASE_URL=http://localhost:3100 -e DEMO_PASSWORD=<demo password> tests/load/browse-and-book.js
k6 run -e BASE_URL=http://localhost:3100 -e SCENARIO=spike tests/load/browse-and-book.js
```

The script sends a distinct `X-Forwarded-For` per virtual user. The server must treat the
load generator as one trusted proxy hop (`TRUSTED_PROXY_HOPS=1`); otherwise the per-address
sign-in limiter (40 attempts in 15 minutes) will, correctly, reject the test.

## Scenarios (`SCENARIO=`)

| Name | Shape | What it answers |
|---|---|---|
| `baseline` (default) | 20 virtual users for 5 minutes | Does a pilot-sized evening peak stay inside the targets? |
| `ramp` | 0 to 150 users over 10 minutes, hold 5 | Where do response times bend, and which resource saturates first? |
| `spike` | 10 to 200 users in 30 seconds, hold 2 minutes, back to 10 | Does the app recover after a timetable-release style burst? Does the connection pool queue or fail? |
| `soak` | 30 users for 2 hours | Leaks: memory, connections, outbox backlog, rate-limit table growth |

Traffic mix per virtual user, weighted to look like real use:

- 45% anonymous browsing: home, expert search with filters, a profile, pricing.
- 40% signed-in student: session, requests, bookings, notifications, community feed, a post, conversations, and occasionally a message.
- 15% signed-in expert: opportunities, bookings, earnings, proposals.

Messages are rate-limited by design, so HTTP 429 on that call is expected and counted separately.

Not covered, deliberately: registration at volume (fills the database and the email
pipeline), simulated checkout (a single webhook path: test it functionally), and file
uploads (test with the real scanner and storage).

## Targets for a pilot

| Measure | Target |
|---|---|
| API p95 | under 400 ms |
| API p99 | under 1 s |
| Public page time to first byte, p95 | under 600 ms |
| Unexpected errors | fewer than 50 per run |
| Postgres connections | below pool size times instances, nothing waiting |

## Watch while it runs

- `docker stats` for the web, worker and db containers.
- `select count(*), state from pg_stat_activity group by 2;`
- Web logs for 5xx responses; worker logs for outbox backlog.
- Afterwards: `select count(*) from afterclass.outbox where delivered_at is null;`

## What single-user measurement already showed

See `docs/ACCESSIBILITY_PERFORMANCE.md`. The two queries that degraded with data volume
(expert search and the community feed) are fixed by
`supabase/migrations/20261203000100_performance_indexes.sql`. Expert search still ranks up
to 300 candidates in the application, which is the next ceiling.
