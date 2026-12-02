# API reference (v1)

Base path: `/api/v1`. One API serves the mobile app and any future client; the web app
calls the same domain services in-process. The route table is
`packages/server/src/http/routes.ts`, request schemas are the zod schemas in
`packages/core/src/schemas.ts`, and response types are mirrored in `packages/api-client`.

## Conventions

- **JSON** in and out. Success: `{ "data": … }`. Failure: `{ "error": { "code", "message", "fields"? } }`.
- **Error codes → HTTP status:** `VALIDATION` 400/422, `UNAUTHENTICATED` 401, `MFA_REQUIRED` 401,
  `FORBIDDEN` 403, `NOT_FOUND` 404, `CONFLICT` 409, `POLICY_REVIEW` 409/422, `PAYMENT_PENDING` 409,
  `RATE_LIMITED` 429, `INTERNAL` 500. Clients should branch on `code`.
- **Authentication:** web uses the HttpOnly `ac_session` cookie; mobile sends
  `Authorization: Bearer <token>` obtained from `POST /auth/login` with `client: "mobile"`.
  Staff accounts cannot use the mobile client and must complete MFA.
- **CSRF:** cookie-authenticated unsafe requests must be same-origin. Bearer requests are exempt.
- **Authorisation** is enforced in the services. Objects outside the caller's scope return `404`.
- **Money** is integer minor units (`*_minor`) with a `currency`.
- **Identifiers** are UUIDs; malformed ones return `404`.
- **Pagination:** `?page=` and `?pageSize=` where a list supports it.
- **Idempotency:** payment-creating calls accept an `Idempotency-Key` header.
- **Rate limits** apply to sign-in, registration, password reset, messaging and posting.

Auth column: `public` = no session needed; `partial` = a session that may not yet have
passed MFA; `session` = a full session. Automation endpoints (`/automation/*`) use scoped
API keys instead and are documented in `automations/README.md`.

## Webhooks

`POST /webhooks/payments/:provider` (only `simulated` exists) receives signed events from the simulated payment
provider (`x-simulated-signature: t=…,v1=…`). Processing is idempotent per provider event.

## Routes

Generated from the route table.

### `health`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/health` | public |

### `auth`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/auth/register` | public |
| POST | `/api/v1/auth/login` | public |
| POST | `/api/v1/auth/logout` | partial |
| GET | `/api/v1/auth/session` | partial |
| POST | `/api/v1/auth/verify-email` | public |
| POST | `/api/v1/auth/resend-verification` | session |
| POST | `/api/v1/auth/password/forgot` | public |
| POST | `/api/v1/auth/password/reset` | public |
| POST | `/api/v1/auth/password/change` | session |
| POST | `/api/v1/auth/mfa/enrol` | partial |
| POST | `/api/v1/auth/mfa/confirm` | partial |
| POST | `/api/v1/auth/mfa/verify` | partial |
| POST | `/api/v1/auth/mfa/disable` | session |
| GET | `/api/v1/auth/sessions` | session |
| DELETE | `/api/v1/auth/sessions/:id` | session |

### `me`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/me` | session |
| PATCH | `/api/v1/me` | session |
| PUT | `/api/v1/me/consent` | session |
| GET | `/api/v1/me/notification-preferences` | session |
| PUT | `/api/v1/me/notification-preferences` | session |
| GET | `/api/v1/me/export` | session |
| POST | `/api/v1/me/delete` | session |
| GET | `/api/v1/me/moderation` | session |

### `appeals`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/appeals` | session |

### `notifications`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/notifications` | session |
| POST | `/api/v1/notifications/read-all` | session |
| POST | `/api/v1/notifications/:id/read` | session |

### `push-tokens`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/push-tokens` | session |

### `catalog`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/catalog/subjects` | public |

### `talent`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/talent` | public |
| GET | `/api/v1/talent/:id` | public |

### `services`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/services` | public |
| GET | `/api/v1/services/:id` | public |

### `community`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/community/groups` | public |
| GET | `/api/v1/community/feed` | session |
| GET | `/api/v1/community/pulse` | session |
| GET | `/api/v1/community/groups/:slug` | public |
| POST | `/api/v1/community/groups/:slug/join` | session |
| POST | `/api/v1/community/groups/:slug/leave` | session |
| POST | `/api/v1/community/groups/:slug/posts` | session |
| POST | `/api/v1/community/groups/:slug/events` | session |
| POST | `/api/v1/community/study-groups` | session |
| GET | `/api/v1/community/posts/:id` | session |
| DELETE | `/api/v1/community/posts/:id` | session |
| POST | `/api/v1/community/posts/:id/comments` | session |
| PUT | `/api/v1/community/posts/:id/reaction` | session |
| PUT | `/api/v1/community/posts/:id/saved` | session |
| DELETE | `/api/v1/community/comments/:id` | session |
| POST | `/api/v1/community/comments/:id/helpful` | session |
| GET | `/api/v1/community/events` | session |
| PUT | `/api/v1/community/events/:id/rsvp` | session |
| GET | `/api/v1/community/members/:accountId` | session |

### `fees`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/fees/preview` | public |

### `saved-talent`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/saved-talent` | session |
| PUT | `/api/v1/saved-talent/:talentId` | session |
| DELETE | `/api/v1/saved-talent/:talentId` | session |

### `requests`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/requests` | session |
| POST | `/api/v1/requests` | session |
| GET | `/api/v1/requests/:id` | session |
| PATCH | `/api/v1/requests/:id` | session |
| POST | `/api/v1/requests/:id/submit` | session |
| POST | `/api/v1/requests/:id/cancel` | session |
| GET | `/api/v1/requests/:id/proposals` | session |

### `proposals`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/proposals/:id` | session |
| POST | `/api/v1/proposals/:id/select` | session |
| POST | `/api/v1/proposals/:id/conversation` | session |
| POST | `/api/v1/proposals/:id/withdraw` | session |

### `talent-workspace`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/talent-workspace/overview` | session |
| GET | `/api/v1/talent-workspace/profile` | session |
| POST | `/api/v1/talent-workspace/start` | session |
| PUT | `/api/v1/talent-workspace/profile` | session |
| PUT | `/api/v1/talent-workspace/availability` | session |
| POST | `/api/v1/talent-workspace/portfolio` | session |
| DELETE | `/api/v1/talent-workspace/portfolio/:id` | session |
| POST | `/api/v1/talent-workspace/submit` | session |
| GET | `/api/v1/talent-workspace/performance` | session |
| POST | `/api/v1/talent-workspace/payouts/onboard` | session |
| GET | `/api/v1/talent-workspace/services` | session |
| POST | `/api/v1/talent-workspace/services` | session |
| PATCH | `/api/v1/talent-workspace/services/:id` | session |
| DELETE | `/api/v1/talent-workspace/services/:id` | session |

### `opportunities`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/opportunities` | session |
| GET | `/api/v1/opportunities/:id` | session |
| POST | `/api/v1/opportunities/:id/proposals` | session |

### `my-proposals`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/my-proposals` | session |

### `earnings`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/earnings` | session |

### `reviews`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/reviews/about-me` | session |

### `bookings`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/bookings` | session |
| GET | `/api/v1/bookings/:id` | session |
| POST | `/api/v1/bookings/:id/checkout` | session |
| POST | `/api/v1/bookings/:id/sessions` | session |
| PUT | `/api/v1/bookings/:id/meeting-link` | session |
| POST | `/api/v1/bookings/:id/deliver` | session |
| POST | `/api/v1/bookings/:id/complete` | session |
| POST | `/api/v1/bookings/:id/cancel` | session |
| POST | `/api/v1/bookings/:id/disputes` | session |
| POST | `/api/v1/bookings/:id/reviews` | session |

### `sessions`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/sessions/:sessionId/respond` | session |

### `payments`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/payments` | session |

### `invoices`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/invoices` | session |
| GET | `/api/v1/invoices/:id` | session |

### `organisations`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/organisations` | session |
| GET | `/api/v1/organisations/:orgId` | session |
| PATCH | `/api/v1/organisations/:orgId` | session |
| POST | `/api/v1/organisations/:orgId/clarification` | session |
| GET | `/api/v1/organisations/:orgId/overview` | session |
| GET | `/api/v1/organisations/:orgId/spending` | session |
| GET | `/api/v1/organisations/:orgId/team` | session |
| POST | `/api/v1/organisations/:orgId/team/invitations` | session |
| DELETE | `/api/v1/organisations/:orgId/team/invitations/:id` | session |
| PATCH | `/api/v1/organisations/:orgId/team/members/:accountId` | session |
| DELETE | `/api/v1/organisations/:orgId/team/members/:accountId` | session |
| GET | `/api/v1/organisations/:orgId/learners` | session |
| POST | `/api/v1/organisations/:orgId/learners` | session |
| POST | `/api/v1/organisations/:orgId/learners/:id/revoke` | session |
| GET | `/api/v1/organisations/:orgId/preferred-talent` | session |
| PUT | `/api/v1/organisations/:orgId/preferred-talent/:talentId` | session |
| DELETE | `/api/v1/organisations/:orgId/preferred-talent/:talentId` | session |

### `invitations`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/invitations/accept` | session |

### `conversations`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/conversations` | session |
| GET | `/api/v1/conversations/:id` | session |
| POST | `/api/v1/conversations/:id/messages` | session |

### `files`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/files` | session |
| GET | `/api/v1/files/:id/link` | session |
| GET | `/api/v1/files/:id/content` | session |

### `reports`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/reports` | session |

### `blocks`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/blocks` | session |
| PUT | `/api/v1/blocks/:accountId` | session |
| DELETE | `/api/v1/blocks/:accountId` | session |

### `support`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/support/tickets` | session |
| POST | `/api/v1/support/tickets` | session |
| GET | `/api/v1/support/tickets/:id` | session |
| POST | `/api/v1/support/tickets/:id/replies` | session |

### `webhooks`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/webhooks/payments/:provider` | provider signature |

### `ops/overview`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/overview` | session |

### `ops/requests`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/requests` | session |
| POST | `/api/v1/ops/requests/:id/decision` | session |
| GET | `/api/v1/ops/requests/:id/suggestions` | session |

### `ops/proposals`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/proposals` | session |
| POST | `/api/v1/ops/proposals/:id/decision` | session |

### `ops/verification`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/verification` | session |
| GET | `/api/v1/ops/verification/:id` | session |
| POST | `/api/v1/ops/verification/:id/decision` | session |

### `ops/moderation`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/moderation` | session |
| GET | `/api/v1/ops/moderation/:id` | session |
| POST | `/api/v1/ops/moderation/:id/decision` | session |

### `ops/cases`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/cases` | session |
| GET | `/api/v1/ops/cases/:id` | session |
| POST | `/api/v1/ops/cases/:id/decision` | session |

### `ops/payouts`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/payouts` | session |
| POST | `/api/v1/ops/payouts/:id/release` | session |

### `ops/bookings`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/ops/bookings/:id/confirm-completion` | session |

### `ops/reconciliation`

| Method | Path | Auth |
|---|---|---|
| POST | `/api/v1/ops/reconciliation` | session |

### `ops/ledger`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/ledger` | session |

### `ops/audit`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/audit` | session |

### `ops/analytics`

| Method | Path | Auth |
|---|---|---|
| GET | `/api/v1/ops/analytics/marketplace` | session |