# Seed data

Reference data (policies, subjects, community groups, the default fee schedule, settings)
is part of the migrations (`20261201000700_reference_data.sql`) and exists in every environment.

**Demo data is not SQL.** It is created by `packages/server/src/scripts/seed.ts`, which
calls the real domain services, so demo records obey every rule the product enforces
(moderation, verification, fee calculation, ledger postings, state transitions).

```
npm run db:reset   # optional: start clean (local database hosts only)
npm run db:seed
```

Everything is synthetic. All addresses use the reserved `afterclass.example` domain.
Password for every demo account: `afterclass-demo-2026`.

| Account | Role |
|---|---|
| `alex`, `priya`, `tom`, `lina` | Students |
| `maya`, `sam`, `aisha`, `leo`, `noah`, `zara` | Approved talent |
| `kofi` | Talent applicant awaiting verification |
| `olivia` (owner), `ben` (coordinator) | Approved partner "Northfield Tutors" |
| `hana` | Owner of pending partner "Brightside Language School" |
| `admin`, `moderator`, `support`, `finance`, `verifier` | Staff (MFA required) |

Staff sign-in needs a TOTP code. The seed writes the demo secrets to
`.data/dev-credentials.json` (git-ignored). Print a current code with:

```
npm run dev:totp -- moderator@afterclass.example
```

Never run the seed against a production database, and never reuse these credentials.
