/**
 * Operations console services (ADM-01…04, GROW-02, NFR-05).
 *
 * Every function names the staff permission it needs. A role sees only the
 * queues and figures it has a reason to (ADM-01), and every privileged
 * mutation writes an audit event with actor, reason and target.
 */
import {
  DEFAULT_SETTINGS,
  STAFF_ROLES,
  conflict,
  forbidden,
  invalid,
  notFound,
  staffCan,
  type SettingKey,
  type StaffRole,
} from "@afterclass/core";
import { requireStaff, type Actor } from "../context";
import { exec, maybeOne, one, q, tx } from "../db";
import { notify } from "../notify";
import { audit, clampPage, recordTransition, type Page } from "../platform";
import { revokeAllSessions } from "./identity";

/* ───────────── Overview ───────────── */

export interface OpsOverview {
  queues: Array<{ key: string; label: string; count: number; href: string }>;
  headline: { gmvMinor: number; platformFeesMinor: number; paidBookings: number; activeMembers: number } | null;
}

export async function getOpsOverview(actor: Actor): Promise<OpsOverview> {
  requireStaff(actor, "ops.overview.view");
  const can = (permission: Parameters<typeof staffCan>[1]) => staffCan(actor.staffRoles, permission);
  const counts = await one<Record<string, number>>(
    `SELECT
       (SELECT count(*)::int FROM verification_cases WHERE status = 'pending') AS verification,
       (SELECT count(*)::int FROM requests WHERE state IN ('submitted', 'in_review')) AS requests,
       (SELECT count(*)::int FROM proposals WHERE state = 'submitted' AND moderation_state = 'pending') AS proposals,
       (SELECT count(*)::int FROM service_listings WHERE state = 'in_review') AS listings,
       (SELECT count(*)::int FROM moderation_cases WHERE status IN ('open', 'review', 'appealed')) AS moderation,
       (SELECT count(*)::int FROM appeals WHERE status = 'open') AS appeals,
       (SELECT count(*)::int FROM support_tickets WHERE status = 'open') AS tickets,
       (SELECT count(*)::int FROM financial_cases WHERE state IN ('open', 'investigating')) AS cases,
       (SELECT count(*)::int FROM finance_exceptions WHERE state = 'open') AS exceptions,
       (SELECT count(*)::int FROM transfers WHERE state IN ('eligible', 'failed')) AS payouts,
       (SELECT count(*)::int FROM bookings WHERE state = 'completion_pending'
          AND delivered_at < now() - make_interval(days => coalesce((SELECT (value #>> '{}')::int FROM settings WHERE key = 'booking.completion_window_days'), 3))) AS completion`,
  );
  const queues: OpsOverview["queues"] = [];
  const add = (show: boolean, key: string, label: string, href: string) => {
    if (show) queues.push({ key, label, count: counts[key] ?? 0, href });
  };
  add(can("verification.review"), "verification", "Verification applications", "/ops/verification");
  add(can("requests.moderate"), "requests", "Requests awaiting review", "/ops/requests");
  add(can("proposals.moderate"), "proposals", "Proposals awaiting review", "/ops/proposals");
  add(can("listings.moderate"), "listings", "Service listings awaiting review", "/ops/listings");
  add(can("reports.handle"), "moderation", "Reports and flagged content", "/ops/moderation");
  add(can("reports.handle"), "appeals", "Appeals", "/ops/appeals");
  add(can("support.handle"), "tickets", "Support tickets", "/ops/support");
  add(can("bookings.confirm_completion"), "completion", "Completions past the review window", "/ops/bookings?queue=completion");
  add(can("disputes.view"), "cases", "Disputes and refund cases", "/ops/cases");
  add(can("finance.view"), "exceptions", "Finance exceptions", "/ops/finance/exceptions");
  add(can("finance.payout"), "payouts", "Payouts to release or retry", "/ops/finance/payouts");

  let headline: OpsOverview["headline"] = null;
  if (can("analytics.view") || can("finance.view")) {
    const row = await one<{ gmv: number; fees: number; paid: number; members: number }>(
      `SELECT
         coalesce((SELECT sum(b.base_minor) FROM bookings b WHERE EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL)
                     AND b.created_at > now() - interval '30 days'), 0)::bigint AS gmv,
         coalesce((SELECT sum(l.credit_minor) - sum(l.debit_minor) FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
                    WHERE l.account_code = 'platform_fees' AND e.posted_at > now() - interval '30 days'), 0)::bigint AS fees,
         (SELECT count(*)::int FROM payment_attempts WHERE captured_at > now() - interval '30 days') AS paid,
         (SELECT count(*)::int FROM accounts WHERE kind = 'member' AND status = 'active' AND last_login_at > now() - interval '30 days') AS members`,
    );
    headline = { gmvMinor: row.gmv, platformFeesMinor: row.fees, paidBookings: row.paid, activeMembers: row.members };
  }
  return { queues, headline };
}

/* ───────────── People ───────────── */

export interface AccountListItem {
  id: string;
  display_name: string;
  email: string;
  kind: string;
  status: string;
  email_verified: boolean;
  talent_status: string | null;
  orgs: number;
  created_at: string;
  last_login_at: string | null;
}

export async function listAccounts(
  actor: Actor,
  filter: { query?: string; segment?: "students" | "talent" | "partners" | "staff"; status?: string } = {},
  page?: Partial<Page>,
): Promise<AccountListItem[]> {
  requireStaff(actor, "users.view");
  if (filter.segment === "staff") requireStaff(actor, "staff.manage");
  const { limit, offset } = clampPage(page);
  const pattern = filter.query ? `%${filter.query.replace(/[%_\\]/g, "\\$&")}%` : null;
  return q<AccountListItem>(
    `SELECT a.id, a.display_name, a.email, a.kind, a.status, (a.email_verified_at IS NOT NULL) AS email_verified,
            t.verification_status AS talent_status,
            (SELECT count(*)::int FROM memberships m WHERE m.account_id = a.id AND m.status = 'active') AS orgs,
            a.created_at, a.last_login_at
       FROM accounts a LEFT JOIN talent_profiles t ON t.account_id = a.id
      WHERE a.deleted_at IS NULL
        AND ($1::text IS NULL OR a.display_name ILIKE $1 OR a.email ILIKE $1)
        AND ($2::text IS NULL OR a.status = $2)
        AND CASE $3::text
              WHEN 'staff' THEN a.kind = 'staff'
              WHEN 'talent' THEN a.kind = 'member' AND t.account_id IS NOT NULL
              WHEN 'partners' THEN a.kind = 'member' AND EXISTS (SELECT 1 FROM memberships m WHERE m.account_id = a.id AND m.status = 'active')
              WHEN 'students' THEN a.kind = 'member'
              ELSE a.kind = 'member' END
      ORDER BY a.created_at DESC LIMIT $4 OFFSET $5`,
    [pattern, filter.status ?? null, filter.segment ?? null, limit, offset],
  );
}

/** A deliberately narrow view: enough to support someone, not their messages, evidence or payment details. */
export async function getAccountDetail(actor: Actor, accountId: string) {
  requireStaff(actor, "users.view");
  const account = await maybeOne<{
    id: string;
    kind: string;
    display_name: string;
    email: string;
    status: string;
    status_reason: string | null;
    email_verified_at: string | null;
    country: string | null;
    timezone: string;
    created_at: string;
    last_login_at: string | null;
    talent_status: string | null;
    age_assurance_method: string | null;
  }>(
    `SELECT a.id, a.kind, a.display_name, a.email, a.status, a.status_reason, a.email_verified_at, a.country, a.timezone,
            a.created_at, a.last_login_at, t.verification_status AS talent_status, a.age_assurance_method
       FROM accounts a LEFT JOIN talent_profiles t ON t.account_id = a.id WHERE a.id = $1 AND a.deleted_at IS NULL`,
    [accountId],
  );
  if (!account) throw notFound();
  if (account.kind === "staff") requireStaff(actor, "staff.manage");
  const [roles, memberships, activity, moderation, notes] = await Promise.all([
    q<{ role: string; status: string }>("SELECT role, status FROM account_roles WHERE account_id = $1 ORDER BY role", [accountId]),
    q<{ org_id: string; org_name: string; role: string; status: string }>(
      "SELECT m.org_id, coalesce(o.trading_name, o.legal_name) AS org_name, m.role, m.status FROM memberships m JOIN organisations o ON o.id = m.org_id WHERE m.account_id = $1",
      [accountId],
    ),
    one<{ requests: number; bookings_bought: number; bookings_taught: number; posts: number; open_cases: number }>(
      `SELECT (SELECT count(*)::int FROM requests WHERE buyer_id = $1) AS requests,
              (SELECT count(*)::int FROM bookings WHERE buyer_id = $1) AS bookings_bought,
              (SELECT count(*)::int FROM bookings WHERE talent_id = $1) AS bookings_taught,
              (SELECT count(*)::int FROM posts WHERE author_id = $1 AND status = 'visible') AS posts,
              (SELECT count(*)::int FROM financial_cases c JOIN bookings b ON b.id = c.booking_id
                WHERE (b.buyer_id = $1 OR b.talent_id = $1) AND c.state IN ('open', 'investigating')) AS open_cases`,
      [accountId],
    ),
    one<{ upheld: number; open: number }>(
      `SELECT count(*) FILTER (WHERE action IN ('hide', 'remove', 'warn'))::int AS upheld,
              count(*) FILTER (WHERE status IN ('open', 'review'))::int AS open
         FROM moderation_cases WHERE subject_account_id = $1`,
      [accountId],
    ),
    q<{ id: string; body: string; created_at: string; author: string }>(
      `SELECT n.id, n.body, n.created_at, a.display_name AS author FROM case_notes n JOIN accounts a ON a.id = n.author_id
        WHERE n.object_type = 'account' AND n.object_id = $1 ORDER BY n.created_at DESC`,
      [accountId],
    ),
  ]);
  await audit({ actor, action: "account.viewed", objectType: "account", objectId: accountId });
  return { ...account, roles, memberships, activity, moderation, notes };
}

export async function addAccountNote(actor: Actor, accountId: string, body: string): Promise<void> {
  requireStaff(actor, "users.view");
  const exists = await maybeOne("SELECT 1 FROM accounts WHERE id = $1", [accountId]);
  if (!exists) throw notFound();
  await exec("INSERT INTO case_notes (object_type, object_id, author_id, body) VALUES ('account', $1, $2, $3)", [accountId, actor.accountId, body]);
}

/**
 * SAFE-02: suspension ends every session, hides the person's specialist
 * profile from discovery, and pauses any payout that has not left yet so
 * finance can review it. Bookings already under way are not silently
 * cancelled; they appear in the booking queue for a human to handle.
 */
export async function suspendAccount(actor: Actor, accountId: string, reason: string): Promise<void> {
  requireStaff(actor, "users.suspend");
  if (accountId === actor.accountId) throw forbidden("You cannot suspend your own account.");
  await tx(async () => {
    const account = await maybeOne<{ status: string; kind: string }>("SELECT status, kind FROM accounts WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [accountId]);
    if (!account) throw notFound();
    if (account.kind === "staff") requireStaff(actor, "staff.manage");
    if (account.status !== "active") throw conflict("This account is not active.");
    await exec("UPDATE accounts SET status = 'suspended', status_reason = $2, updated_at = now() WHERE id = $1", [accountId, reason]);
    await revokeAllSessions(accountId);
    const talent = await maybeOne<{ verification_status: string }>("SELECT verification_status FROM talent_profiles WHERE account_id = $1 FOR UPDATE", [accountId]);
    if (talent?.verification_status === "approved") {
      await exec("UPDATE talent_profiles SET verification_status = 'suspended', updated_at = now() WHERE account_id = $1", [accountId]);
      await recordTransition({ objectType: "talent", objectId: accountId, from: "approved", to: "suspended", actor, reason });
    }
    const held = await q<{ id: string }>(
      "UPDATE transfers SET state = 'held', hold_reason = 'Account suspended — finance review required', updated_at = now() WHERE talent_id = $1 AND state = 'eligible' RETURNING id",
      [accountId],
    );
    for (const transfer of held) {
      await recordTransition({ objectType: "transfer", objectId: transfer.id, from: "eligible", to: "held", actor, reason: "Account suspended" });
    }
    await exec("UPDATE proposals SET state = 'withdrawn', updated_at = now() WHERE talent_id = $1 AND state = 'submitted'", [accountId]);
    await audit({ actor, action: "account.suspended", objectType: "account", objectId: accountId, reason, metadata: { payouts_held: held.length } });
  });
}

export async function reinstateAccount(actor: Actor, accountId: string, reason: string): Promise<void> {
  requireStaff(actor, "users.suspend");
  await tx(async () => {
    const account = await maybeOne<{ status: string; kind: string }>("SELECT status, kind FROM accounts WHERE id = $1 AND deleted_at IS NULL FOR UPDATE", [accountId]);
    if (!account) throw notFound();
    if (account.kind === "staff") requireStaff(actor, "staff.manage");
    if (account.status !== "suspended") throw conflict("This account is not suspended.");
    await exec("UPDATE accounts SET status = 'active', status_reason = NULL, updated_at = now() WHERE id = $1", [accountId]);
    // A previously verified specialist returns to approved; the original verification decision still stands.
    const restored = await exec("UPDATE talent_profiles SET verification_status = 'approved', updated_at = now() WHERE account_id = $1 AND verification_status = 'suspended'", [accountId]);
    if (restored > 0) await recordTransition({ objectType: "talent", objectId: accountId, from: "suspended", to: "approved", actor, reason });
    await audit({ actor, action: "account.reinstated", objectType: "account", objectId: accountId, reason });
    await notify({
      accountId,
      category: "account",
      title: "Your account has been reinstated",
      body: "You can use AfterClass again. Thank you for your patience.",
      link: "/app",
      dedupeKey: `reinstated:${accountId}:${Date.now()}`,
    });
  });
}

/* ───────────── Partner organisations ───────────── */

export async function listOrganisations(actor: Actor, filter: { status?: string; query?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "users.view");
  const { limit, offset } = clampPage(page);
  const pattern = filter.query ? `%${filter.query.replace(/[%_\\]/g, "\\$&")}%` : null;
  return q<{ id: string; legal_name: string; trading_name: string | null; country: string; org_type: string; status: string; members: number; bookings: number; created_at: string }>(
    `SELECT o.id, o.legal_name, o.trading_name, o.country, o.org_type, o.status,
            (SELECT count(*)::int FROM memberships m WHERE m.org_id = o.id AND m.status = 'active') AS members,
            (SELECT count(*)::int FROM bookings b WHERE b.org_id = o.id AND b.state <> 'cancelled') AS bookings,
            o.created_at
       FROM organisations o
      WHERE ($1::text IS NULL OR o.status = $1) AND ($2::text IS NULL OR o.legal_name ILIKE $2 OR o.trading_name ILIKE $2)
      ORDER BY o.created_at DESC LIMIT $3 OFFSET $4`,
    [filter.status ?? null, pattern, limit, offset],
  );
}

export async function getOrganisationDetail(actor: Actor, orgId: string) {
  requireStaff(actor, "users.view");
  const org = await maybeOne<Record<string, unknown> & { id: string; status: string }>(
    `SELECT id, legal_name, trading_name, country, org_type, website, registration_number, service_description,
            learner_authorisation_process, representative_role, billing_email, status, status_reason, approved_at, created_at
       FROM organisations WHERE id = $1`,
    [orgId],
  );
  if (!org) throw notFound();
  const [members, activity, share] = await Promise.all([
    q<{ account_id: string; display_name: string; role: string; status: string }>(
      "SELECT m.account_id, a.display_name, m.role, m.status FROM memberships m JOIN accounts a ON a.id = m.account_id WHERE m.org_id = $1 ORDER BY m.status, m.role",
      [orgId],
    ),
    one<{ learners: number; requests: number; rejected_requests: number; bookings: number; disputes: number }>(
      `SELECT (SELECT count(*)::int FROM learner_refs WHERE org_id = $1) AS learners,
              (SELECT count(*)::int FROM requests WHERE org_id = $1) AS requests,
              (SELECT count(*)::int FROM requests WHERE org_id = $1 AND state = 'rejected') AS rejected_requests,
              (SELECT count(*)::int FROM bookings WHERE org_id = $1 AND state <> 'cancelled') AS bookings,
              (SELECT count(*)::int FROM financial_cases c JOIN bookings b ON b.id = c.booking_id WHERE b.org_id = $1 AND c.kind = 'dispute') AS disputes`,
      [orgId],
    ),
    // GTM §04: watch partner concentration (target: no single partner above 30% of monthly GMV).
    one<{ org_gmv: number; total_gmv: number }>(
      `SELECT coalesce(sum(b.base_minor) FILTER (WHERE b.org_id = $1), 0)::bigint AS org_gmv, coalesce(sum(b.base_minor), 0)::bigint AS total_gmv
         FROM bookings b WHERE b.created_at > now() - interval '30 days'
          AND EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL)`,
      [orgId],
    ),
  ]);
  await audit({ actor, action: "organisation.viewed", objectType: "organisation", objectId: orgId, orgId });
  return { ...org, members, activity, gmvSharePct: share.total_gmv > 0 ? Math.round((share.org_gmv / share.total_gmv) * 100) : 0 };
}

/** Suspends new procurement. Existing bookings stay as they are and are routed to human review. */
export async function setOrganisationSuspended(actor: Actor, orgId: string, suspended: boolean, reason: string): Promise<void> {
  requireStaff(actor, "users.suspend");
  await tx(async () => {
    const org = await maybeOne<{ status: string }>("SELECT status FROM organisations WHERE id = $1 FOR UPDATE", [orgId]);
    if (!org) throw notFound();
    if (suspended && org.status !== "approved") throw conflict("Only an approved organisation can be suspended.");
    if (!suspended && org.status !== "suspended") throw conflict("This organisation is not suspended.");
    const next = suspended ? "suspended" : "approved";
    await exec("UPDATE organisations SET status = $2, status_reason = $3, updated_at = now() WHERE id = $1", [orgId, next, suspended ? reason : null]);
    await recordTransition({ objectType: "organisation", objectId: orgId, from: org.status, to: next, actor, reason });
    if (suspended) {
      // Requests not yet awarded are withdrawn from the marketplace.
      await exec("UPDATE requests SET state = 'cancelled', updated_at = now() WHERE org_id = $1 AND state IN ('draft', 'submitted', 'in_review', 'clarification', 'open')", [orgId]);
    }
    await audit({ actor, action: suspended ? "organisation.suspended" : "organisation.reinstated", objectType: "organisation", objectId: orgId, orgId, reason });
  });
}

/* ───────────── Bookings oversight ───────────── */

export async function listAllBookings(actor: Actor, filter: { state?: string; query?: string } = {}, page?: Partial<Page>) {
  requireStaff(actor, "bookings.view");
  const { limit, offset } = clampPage(page);
  const pattern = filter.query ? `%${filter.query.replace(/[%_\\]/g, "\\$&")}%` : null;
  return q<{ id: string; title: string; state: string; buyer_type: string; talent_name: string; base_minor: number; total_minor: number; currency: string; created_at: string; open_case: boolean }>(
    `SELECT b.id, (b.scope_snapshot ->> 'title') AS title, b.state, CASE WHEN b.org_id IS NULL THEN 'student' ELSE 'partner' END AS buyer_type,
            t.display_name AS talent_name, b.base_minor, b.total_minor, b.currency, b.created_at,
            EXISTS (SELECT 1 FROM financial_cases c WHERE c.booking_id = b.id AND c.state IN ('open', 'investigating')) AS open_case
       FROM bookings b JOIN talent_profiles t ON t.account_id = b.talent_id
      WHERE ($1::text IS NULL OR b.state = $1) AND ($2::text IS NULL OR (b.scope_snapshot ->> 'title') ILIKE $2 OR t.display_name ILIKE $2)
      ORDER BY b.created_at DESC LIMIT $3 OFFSET $4`,
    [filter.state ?? null, pattern, limit, offset],
  );
}

/* ───────────── Analytics (measurement dictionary, PRD-001 §12) ───────────── */

export interface MarketplaceAnalytics {
  windowDays: number;
  qualifiedRequests: number;
  matchedWithin24h: number;
  matchRate24h: number | null;
  paidBookings: number;
  conversionRate: number | null;
  completedBookings: number;
  completionRate: number | null;
  disputeRate: number | null;
  firstTimeBuyers: number;
  repeatBuyers30d: number;
  repeatRate30d: number | null;
  gmvMinor: number;
  platformFeesMinor: number;
  refundsMinor: number;
  byChannel: Array<{ channel: string; bookings: number; gmv_minor: number }>;
  bySubject: Array<{ subject: string; requests: number; bookings: number; gmv_minor: number }>;
  weekly: Array<{ week: string; requests: number; bookings: number; gmv_minor: number }>;
  supply: { verifiedTalent: number; withAvailability: number; activePartners: number };
  northStar: number;
}

const rate = (numerator: number, denominator: number) => (denominator > 0 ? Math.round((numerator / denominator) * 1000) / 10 : null);

export async function getMarketplaceAnalytics(actor: Actor, windowDays = 30): Promise<MarketplaceAnalytics> {
  requireStaff(actor, "analytics.view");
  const days = Math.min(Math.max(Math.trunc(windowDays), 7), 365);
  const core = await one<{
    qualified: number;
    qualified_mature: number;
    matched: number;
    paid: number;
    completed: number;
    accepted_mature: number;
    disputed: number;
    gmv: number;
    fees: number;
    refunds: number;
    first_buyers_mature: number;
    repeat_buyers: number;
    verified_talent: number;
    with_availability: number;
    active_partners: number;
    north_star: number;
  }>(
    `WITH paid AS (
       SELECT b.id, b.buyer_id, b.org_id, b.base_minor, b.state, p.captured_at
         FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id AND p.captured_at IS NOT NULL
     ), firsts AS (
       SELECT coalesce(org_id, buyer_id) AS buyer_key, min(captured_at) AS first_at FROM paid GROUP BY 1
     )
     SELECT
       (SELECT count(*)::int FROM requests WHERE opened_at > now() - make_interval(days => $1)) AS qualified,
       -- Only requests with a full 24-hour observation window count toward the match rate.
       (SELECT count(*)::int FROM requests WHERE opened_at > now() - make_interval(days => $1) AND opened_at < now() - interval '24 hours') AS qualified_mature,
       (SELECT count(*)::int FROM requests r WHERE r.opened_at > now() - make_interval(days => $1) AND r.opened_at < now() - interval '24 hours'
          AND EXISTS (SELECT 1 FROM proposals p WHERE p.request_id = r.id AND p.moderation_state = 'approved' AND p.created_at <= r.opened_at + interval '24 hours')) AS matched,
       (SELECT count(*)::int FROM paid WHERE captured_at > now() - make_interval(days => $1)) AS paid,
       (SELECT count(*)::int FROM paid WHERE captured_at > now() - make_interval(days => $1) AND state = 'completed') AS completed,
       (SELECT count(*)::int FROM paid WHERE captured_at > now() - make_interval(days => $1) AND state IN ('completed', 'cancelled')) AS accepted_mature,
       (SELECT count(DISTINCT c.booking_id)::int FROM financial_cases c JOIN paid ON paid.id = c.booking_id
         WHERE paid.captured_at > now() - make_interval(days => $1)) AS disputed,
       coalesce((SELECT sum(base_minor) FROM paid WHERE captured_at > now() - make_interval(days => $1)), 0)::bigint AS gmv,
       coalesce((SELECT sum(l.credit_minor) - sum(l.debit_minor) FROM journal_lines l JOIN journal_entries e ON e.id = l.entry_id
                  WHERE l.account_code = 'platform_fees' AND e.posted_at > now() - make_interval(days => $1)), 0)::bigint AS fees,
       coalesce((SELECT sum(amount_minor) FROM refunds WHERE state = 'succeeded' AND updated_at > now() - make_interval(days => $1)), 0)::bigint AS refunds,
       -- 30-day repeat: first-time buyers whose 30-day window has fully elapsed.
       (SELECT count(*)::int FROM firsts WHERE first_at > now() - make_interval(days => $1 + 30) AND first_at < now() - interval '30 days') AS first_buyers_mature,
       (SELECT count(*)::int FROM firsts f WHERE f.first_at > now() - make_interval(days => $1 + 30) AND f.first_at < now() - interval '30 days'
          AND EXISTS (SELECT 1 FROM paid p2 WHERE coalesce(p2.org_id, p2.buyer_id) = f.buyer_key AND p2.captured_at > f.first_at AND p2.captured_at <= f.first_at + interval '30 days')) AS repeat_buyers,
       (SELECT count(*)::int FROM talent_profiles t JOIN accounts a ON a.id = t.account_id WHERE t.verification_status = 'approved' AND a.status = 'active') AS verified_talent,
       (SELECT count(DISTINCT v.talent_id)::int FROM talent_availability v JOIN talent_profiles t ON t.account_id = v.talent_id WHERE t.verification_status = 'approved') AS with_availability,
       (SELECT count(DISTINCT org_id)::int FROM paid WHERE org_id IS NOT NULL AND captured_at > now() - make_interval(days => $1)) AS active_partners,
       -- North Star: unique adult learners who received a verified service or meaningful peer support this week.
       (SELECT count(DISTINCT who)::int FROM (
          SELECT b.buyer_id AS who FROM bookings b WHERE b.completed_at > now() - interval '7 days'
          UNION
          SELECT p.author_id FROM posts p WHERE p.status = 'visible' AND p.kind = 'question'
            AND EXISTS (SELECT 1 FROM comments c WHERE c.post_id = p.id AND c.status = 'visible' AND c.author_id <> p.author_id AND c.created_at > now() - interval '7 days')
        ) s) AS north_star`,
    [days],
  );
  const byChannel = await q<{ channel: string; bookings: number; gmv_minor: number }>(
    `SELECT CASE WHEN b.org_id IS NULL THEN 'Direct students' ELSE 'Partners' END AS channel, count(*)::int AS bookings, sum(b.base_minor)::bigint AS gmv_minor
       FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id AND p.captured_at > now() - make_interval(days => $1)
      GROUP BY 1 ORDER BY 1`,
    [days],
  );
  const bySubject = await q<{ subject: string; requests: number; bookings: number; gmv_minor: number }>(
    `SELECT s.name AS subject,
            count(DISTINCT r.id) FILTER (WHERE r.opened_at > now() - make_interval(days => $1))::int AS requests,
            count(DISTINCT b.id) FILTER (WHERE p.captured_at > now() - make_interval(days => $1))::int AS bookings,
            coalesce(sum(b.base_minor) FILTER (WHERE p.captured_at > now() - make_interval(days => $1)), 0)::bigint AS gmv_minor
       FROM subjects s LEFT JOIN requests r ON r.subject_id = s.id
       LEFT JOIN bookings b ON b.request_id = r.id LEFT JOIN payment_attempts p ON p.booking_id = b.id AND p.captured_at IS NOT NULL
      GROUP BY s.name HAVING count(DISTINCT r.id) FILTER (WHERE r.opened_at > now() - make_interval(days => $1)) > 0
      ORDER BY 4 DESC, 2 DESC`,
    [days],
  );
  const weekly = await q<{ week: string; requests: number; bookings: number; gmv_minor: number }>(
    `SELECT to_char(w.week, 'YYYY-MM-DD') AS week,
            (SELECT count(*)::int FROM requests r WHERE r.opened_at >= w.week AND r.opened_at < w.week + interval '7 days') AS requests,
            (SELECT count(*)::int FROM payment_attempts p WHERE p.captured_at >= w.week AND p.captured_at < w.week + interval '7 days') AS bookings,
            coalesce((SELECT sum(b.base_minor) FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id
                       WHERE p.captured_at >= w.week AND p.captured_at < w.week + interval '7 days'), 0)::bigint AS gmv_minor
       FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '7 days') AS w(week)
      ORDER BY w.week`,
  );
  return {
    windowDays: days,
    qualifiedRequests: core.qualified,
    matchedWithin24h: core.matched,
    matchRate24h: rate(core.matched, core.qualified_mature),
    paidBookings: core.paid,
    conversionRate: rate(core.paid, core.qualified),
    completedBookings: core.completed,
    completionRate: rate(core.completed, core.accepted_mature),
    disputeRate: rate(core.disputed, core.paid),
    firstTimeBuyers: core.first_buyers_mature,
    repeatBuyers30d: core.repeat_buyers,
    repeatRate30d: rate(core.repeat_buyers, core.first_buyers_mature),
    gmvMinor: core.gmv,
    platformFeesMinor: core.fees,
    refundsMinor: core.refunds,
    byChannel,
    bySubject,
    weekly,
    supply: { verifiedTalent: core.verified_talent, withAvailability: core.with_availability, activePartners: core.active_partners },
    northStar: core.north_star,
  };
}

export interface GrowthAnalytics {
  windowDays: number;
  signups: number;
  verifiedSignups: number;
  funnel: Array<{ step: string; count: number }>;
  sources: Array<{ source: string; signups: number; first_requests: number; first_bookings: number }>;
  weeklySignups: Array<{ week: string; signups: number }>;
  community: { posts: number; replies: number; activePosters: number; questionsAnswered: number; questions: number };
  consent: { analyticsOptIn: number; marketingOptIn: number; members: number };
}

/** GROW-01: attribution is only ever recorded for people who consented to analytics; everyone else is "Not shared". */
export async function getGrowthAnalytics(actor: Actor, windowDays = 30): Promise<GrowthAnalytics> {
  requireStaff(actor, "analytics.view");
  const days = Math.min(Math.max(Math.trunc(windowDays), 7), 365);
  const funnel = await one<{ signups: number; verified: number; requested: number; qualified: number; booked: number; completed: number }>(
    `WITH cohort AS (SELECT id FROM accounts WHERE kind = 'member' AND created_at > now() - make_interval(days => $1))
     SELECT (SELECT count(*)::int FROM cohort) AS signups,
            (SELECT count(*)::int FROM cohort c JOIN accounts a ON a.id = c.id WHERE a.email_verified_at IS NOT NULL) AS verified,
            (SELECT count(DISTINCT r.buyer_id)::int FROM requests r JOIN cohort c ON c.id = r.buyer_id WHERE r.submitted_at IS NOT NULL) AS requested,
            (SELECT count(DISTINCT r.buyer_id)::int FROM requests r JOIN cohort c ON c.id = r.buyer_id WHERE r.opened_at IS NOT NULL) AS qualified,
            (SELECT count(DISTINCT b.buyer_id)::int FROM bookings b JOIN cohort c ON c.id = b.buyer_id
              WHERE EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL)) AS booked,
            (SELECT count(DISTINCT b.buyer_id)::int FROM bookings b JOIN cohort c ON c.id = b.buyer_id WHERE b.state = 'completed') AS completed`,
    [days],
  );
  const sources = await q<{ source: string; signups: number; first_requests: number; first_bookings: number }>(
    `SELECT coalesce(nullif(a.attribution ->> 'source', ''), CASE WHEN a.analytics_consent THEN 'Direct / unknown' ELSE 'Not shared' END) AS source,
            count(*)::int AS signups,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM requests r WHERE r.buyer_id = a.id AND r.submitted_at IS NOT NULL))::int AS first_requests,
            count(*) FILTER (WHERE EXISTS (SELECT 1 FROM bookings b JOIN payment_attempts p ON p.booking_id = b.id AND p.captured_at IS NOT NULL WHERE b.buyer_id = a.id))::int AS first_bookings
       FROM accounts a WHERE a.kind = 'member' AND a.created_at > now() - make_interval(days => $1)
      GROUP BY 1 ORDER BY 2 DESC`,
    [days],
  );
  const weeklySignups = await q<{ week: string; signups: number }>(
    `SELECT to_char(w.week, 'YYYY-MM-DD') AS week,
            (SELECT count(*)::int FROM accounts a WHERE a.kind = 'member' AND a.created_at >= w.week AND a.created_at < w.week + interval '7 days') AS signups
       FROM generate_series(date_trunc('week', now()) - interval '7 weeks', date_trunc('week', now()), interval '7 days') AS w(week) ORDER BY w.week`,
  );
  const community = await one<GrowthAnalytics["community"]>(
    `SELECT (SELECT count(*)::int FROM posts WHERE status = 'visible' AND created_at > now() - make_interval(days => $1)) AS posts,
            (SELECT count(*)::int FROM comments WHERE status = 'visible' AND created_at > now() - make_interval(days => $1)) AS replies,
            (SELECT count(DISTINCT author_id)::int FROM (
               SELECT author_id FROM posts WHERE status = 'visible' AND created_at > now() - make_interval(days => $1)
               UNION ALL SELECT author_id FROM comments WHERE status = 'visible' AND created_at > now() - make_interval(days => $1)) x) AS "activePosters",
            (SELECT count(*)::int FROM posts p WHERE p.kind = 'question' AND p.status = 'visible' AND p.created_at > now() - make_interval(days => $1)
               AND EXISTS (SELECT 1 FROM comments c WHERE c.post_id = p.id AND c.status = 'visible' AND c.author_id <> p.author_id)) AS "questionsAnswered",
            (SELECT count(*)::int FROM posts p WHERE p.kind = 'question' AND p.status = 'visible' AND p.created_at > now() - make_interval(days => $1)) AS questions`,
    [days],
  );
  const consent = await one<{ analytics: number; marketing: number; members: number }>(
    `SELECT count(*) FILTER (WHERE analytics_consent)::int AS analytics, count(*) FILTER (WHERE marketing_consent)::int AS marketing, count(*)::int AS members
       FROM accounts WHERE kind = 'member' AND status = 'active'`,
  );
  return {
    windowDays: days,
    signups: funnel.signups,
    verifiedSignups: funnel.verified,
    funnel: [
      { step: "Registered", count: funnel.signups },
      { step: "Verified email", count: funnel.verified },
      { step: "Submitted a request", count: funnel.requested },
      { step: "Request approved", count: funnel.qualified },
      { step: "Paid booking", count: funnel.booked },
      { step: "Completed booking", count: funnel.completed },
    ],
    sources,
    weeklySignups,
    community,
    consent: { analyticsOptIn: consent.analytics, marketingOptIn: consent.marketing, members: consent.members },
  };
}

/* ───────────── Audit log ───────────── */

export async function listAuditEvents(
  actor: Actor,
  filter: { action?: string; objectType?: string; objectId?: string; actorId?: string } = {},
  page?: Partial<Page>,
) {
  requireStaff(actor, "audit.view");
  const { limit, offset } = clampPage(page ?? { limit: 50 });
  return q<{ id: number; actor_id: string | null; actor_name: string | null; actor_kind: string; action: string; object_type: string; object_id: string; reason: string | null; metadata: Record<string, unknown>; created_at: string }>(
    `SELECT e.id, e.actor_id, a.display_name AS actor_name, e.actor_kind, e.action, e.object_type, e.object_id, e.reason, e.metadata, e.created_at
       FROM audit_events e LEFT JOIN accounts a ON a.id = e.actor_id
      WHERE ($1::text IS NULL OR e.action ILIKE $1) AND ($2::text IS NULL OR e.object_type = $2)
        AND ($3::text IS NULL OR e.object_id = $3) AND ($4::uuid IS NULL OR e.actor_id = $4)
      ORDER BY e.id DESC LIMIT $5 OFFSET $6`,
    [filter.action ? `${filter.action.replace(/[%_\\]/g, "\\$&")}%` : null, filter.objectType ?? null, filter.objectId ?? null, filter.actorId ?? null, limit, offset],
  );
}

/* ───────────── System settings ───────────── */

const SETTING_RULES: Record<SettingKey, { label: string; help: string; validate: (value: unknown) => boolean }> = {
  "marketplace.proposal_moderation": {
    label: "Proposal moderation",
    help: "manual: every proposal is reviewed. auto_when_clear: proposals with no screening flags are published immediately.",
    validate: (v) => v === "manual" || v === "auto_when_clear",
  },
  "marketplace.request_expiry_days": { label: "Request expiry (days)", help: "How long an approved request stays open for proposals.", validate: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 90 },
  "marketplace.proposal_expiry_days": { label: "Default proposal expiry (days)", help: "Default validity offered to specialists.", validate: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 30 },
  "marketplace.max_open_proposals_per_request": { label: "Maximum open proposals per request", help: "Keeps comparison manageable and exposure fair.", validate: (v) => Number.isInteger(v) && (v as number) >= 2 && (v as number) <= 50 },
  "booking.completion_window_days": { label: "Completion review window (days)", help: "After this, staff may confirm a delivered session the buyer has not responded to.", validate: (v) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 30 },
  "booking.dispute_window_days": { label: "Dispute window after completion (days)", help: "How long a buyer can raise a problem on a completed booking.", validate: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 60 },
  "booking.full_refund_notice_hours": { label: "Full-refund notice (hours)", help: "Buyer cancellations with at least this much notice are recommended a full refund.", validate: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 168 },
  "booking.late_cancel_refund_bps": { label: "Late-cancellation refund (basis points)", help: "Recommended refund share for late buyer cancellations. 5000 = 50%.", validate: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 10_000 },
  "payments.payout_release": { label: "Payout release", help: "manual: finance releases each payout. auto: eligible payouts are released by the worker.", validate: (v) => v === "manual" || v === "auto" },
  "payments.currency": { label: "Currency", help: "Only GBP is supported until additional corridors are approved.", validate: (v) => v === "GBP" },
  "community.new_post_hold_for_flags": { label: "Hold flagged posts for review", help: "Posts that screening marks as likely prohibited stay hidden until a moderator decides.", validate: (v) => typeof v === "boolean" },
};

export async function listSettings(actor: Actor) {
  requireStaff(actor, "settings.manage");
  const rows = await q<{ key: string; value: unknown; updated_at: string; updated_by_name: string | null }>(
    "SELECT s.key, s.value, s.updated_at, a.display_name AS updated_by_name FROM settings s LEFT JOIN accounts a ON a.id = s.updated_by",
  );
  const stored = new Map(rows.map((r) => [r.key, r]));
  return (Object.keys(DEFAULT_SETTINGS) as SettingKey[]).map((key) => ({
    key,
    label: SETTING_RULES[key].label,
    help: SETTING_RULES[key].help,
    value: (stored.get(key)?.value ?? DEFAULT_SETTINGS[key]) as string | number | boolean,
    defaultValue: DEFAULT_SETTINGS[key] as string | number | boolean,
    updatedAt: stored.get(key)?.updated_at ?? null,
    updatedBy: stored.get(key)?.updated_by_name ?? null,
  }));
}

export async function updateSetting(actor: Actor, key: string, value: string | number | boolean, reason: string): Promise<void> {
  requireStaff(actor, "settings.manage");
  if (!(key in SETTING_RULES)) throw invalid("Unknown setting.");
  const rule = SETTING_RULES[key as SettingKey];
  const fallback = DEFAULT_SETTINGS[key as SettingKey];
  const coerced = typeof fallback === "number" ? Number(value) : typeof fallback === "boolean" ? value === true || value === "true" : String(value);
  if (!rule.validate(coerced)) throw invalid("That value is not allowed for this setting.", { value: "Not allowed" });
  await tx(async () => {
    const before = await maybeOne<{ value: unknown }>("SELECT value FROM settings WHERE key = $1 FOR UPDATE", [key]);
    await exec(
      `INSERT INTO settings (key, value, updated_by, updated_at) VALUES ($1, $2, $3, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`,
      [key, JSON.stringify(coerced), actor.accountId],
    );
    await audit({ actor, action: "settings.updated", objectType: "setting", objectId: key, reason, metadata: { from: before?.value ?? fallback, to: coerced } });
  });
}

/* ───────────── Staff and permissions ───────────── */

export async function listStaff(actor: Actor) {
  requireStaff(actor, "staff.manage");
  return q<{ id: string; display_name: string; email: string; status: string; roles: StaffRole[]; mfa_enrolled: boolean; invite_pending: boolean; last_login_at: string | null; created_at: string }>(
    `SELECT a.id, a.display_name, a.email, a.status,
            coalesce((SELECT array_agg(r.role ORDER BY r.role) FROM account_roles r WHERE r.account_id = a.id AND r.status = 'approved'), '{}') AS roles,
            EXISTS (SELECT 1 FROM mfa_factors m WHERE m.account_id = a.id AND m.confirmed_at IS NOT NULL) AS mfa_enrolled,
            (a.email_verified_at IS NULL) AS invite_pending, a.last_login_at, a.created_at
       FROM accounts a WHERE a.kind = 'staff' AND a.deleted_at IS NULL ORDER BY a.created_at`,
  );
}

export async function setStaffRoles(actor: Actor, accountId: string, roles: StaffRole[], reason: string): Promise<void> {
  requireStaff(actor, "staff.manage");
  const wanted = [...new Set(roles)].filter((r) => STAFF_ROLES.includes(r));
  if (wanted.length === 0) throw invalid("A staff account needs at least one role. Suspend the account to remove access.");
  await tx(async () => {
    const account = await maybeOne("SELECT 1 FROM accounts WHERE id = $1 AND kind = 'staff' AND deleted_at IS NULL FOR UPDATE", [accountId]);
    if (!account) throw notFound();
    if (accountId === actor.accountId && !wanted.includes("admin")) throw forbidden("You cannot remove your own administrator role.");
    const admins = await one<{ n: number }>(
      "SELECT count(*)::int AS n FROM account_roles r JOIN accounts a ON a.id = r.account_id WHERE r.role = 'admin' AND r.status = 'approved' AND a.status = 'active' AND a.id <> $1",
      [accountId],
    );
    if (admins.n === 0 && !wanted.includes("admin")) throw conflict("At least one active administrator is required.");
    await exec("UPDATE account_roles SET status = 'revoked' WHERE account_id = $1 AND role <> ALL($2::text[])", [accountId, wanted]);
    for (const role of wanted) {
      await exec(
        `INSERT INTO account_roles (account_id, role, status, granted_by) VALUES ($1, $2, 'approved', $3)
         ON CONFLICT (account_id, role) DO UPDATE SET status = 'approved', granted_by = EXCLUDED.granted_by, granted_at = now()`,
        [accountId, role, actor.accountId],
      );
    }
    // Permission changes take effect immediately: existing sessions are ended.
    await revokeAllSessions(accountId, accountId === actor.accountId ? actor.sessionId : null);
    await audit({ actor, action: "staff.roles_changed", objectType: "account", objectId: accountId, reason, metadata: { roles: wanted } });
  });
}

/* ───────────── Privacy requests (SAFE-03) ───────────── */

export async function listDeletionRequests(actor: Actor) {
  requireStaff(actor, "users.privacy");
  return q<{ id: string; account_id: string; status: string; reason: string | null; retention_note: string | null; requested_at: string; processed_at: string | null }>(
    "SELECT id, account_id, status, reason, retention_note, requested_at, processed_at FROM deletion_requests ORDER BY requested_at DESC LIMIT 100",
  );
}

/**
 * Subject-access export. A member can export their own data; privacy staff can
 * export on a member's verified request. Other people's personal data
 * (counterparties, message recipients) is not included.
 */
export async function exportAccountData(actor: Actor, accountId: string): Promise<Record<string, unknown>> {
  if (actor.accountId !== accountId) requireStaff(actor, "users.privacy");
  const account = await maybeOne(
    `SELECT id, email, display_name, bio, country, timezone, study_level, institution, marketing_consent, analytics_consent,
            attribution, email_verified_at, created_at, last_login_at FROM accounts WHERE id = $1`,
    [accountId],
  );
  if (!account) throw notFound();
  const [policies, talent, requests, proposals, bookings, posts, comments, messages, reviews, tickets, invoices, sessions] = await Promise.all([
    q("SELECT policy_key, version, accepted_at FROM policy_acceptances WHERE account_id = $1", [accountId]),
    maybeOne("SELECT display_name, headline, bio, qualifications, teaching_experience, languages, hourly_rate_minor, verification_status FROM talent_profiles WHERE account_id = $1", [accountId]),
    q("SELECT id, title, learning_goal, level, state, budget_minor, created_at FROM requests WHERE buyer_id = $1", [accountId]),
    q("SELECT id, request_id, learning_plan, scope, base_minor, state, created_at FROM proposals WHERE talent_id = $1", [accountId]),
    q("SELECT id, state, base_minor, currency, created_at, completed_at, CASE WHEN talent_id = $1 THEN 'specialist' ELSE 'buyer' END AS my_role FROM bookings WHERE buyer_id = $1 OR talent_id = $1", [accountId]),
    q("SELECT id, title, body, kind, status, created_at FROM posts WHERE author_id = $1", [accountId]),
    q("SELECT id, post_id, body, status, created_at FROM comments WHERE author_id = $1", [accountId]),
    q("SELECT id, conversation_id, body, created_at FROM messages WHERE sender_id = $1 AND removed_at IS NULL", [accountId]),
    q("SELECT id, booking_id, rating, body, direction, created_at FROM reviews WHERE author_id = $1", [accountId]),
    q("SELECT id, reference, category, subject, status, created_at FROM support_tickets WHERE requester_id = $1", [accountId]),
    q("SELECT number, kind, total_minor, currency, issued_at FROM invoices WHERE account_id = $1", [accountId]),
    q("SELECT client, device_label, created_at, last_seen_at FROM auth_sessions WHERE account_id = $1 AND revoked_at IS NULL", [accountId]),
  ]);
  await audit({ actor, action: "privacy.data_exported", objectType: "account", objectId: accountId });
  return {
    exported_at: new Date().toISOString(),
    account,
    policy_acceptances: policies,
    talent_profile: talent,
    requests,
    proposals,
    bookings,
    community: { posts, comments },
    messages_sent: messages,
    reviews_written: reviews,
    support_tickets: tickets,
    invoices,
    active_sessions: sessions,
  };
}
