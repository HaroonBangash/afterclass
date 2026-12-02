/**
 * In-app notifications with per-category channel preferences.
 *
 * A notification row is written in the caller's transaction. Email and push
 * are delivered afterwards (immediately after commit where possible, and
 * re-tried by the worker), so a mail outage never rolls back a booking.
 */
import {
  MANDATORY_NOTIFICATION_CATEGORIES,
  NOTIFICATION_CATEGORIES,
  type NotificationCategory,
} from "@afterclass/core";
import type { Actor } from "./context";
import { afterCommit, exec, maybeOne, q } from "./db";
import { appLink, sendMail } from "./mail";

export interface NotifyInput {
  accountId: string;
  category: NotificationCategory;
  title: string;
  /** Keep this generic: no names, amounts, message text or learner details. */
  body: string;
  link?: string;
  /** The same key for the same recipient is delivered once (MSG-03 de-duplication). */
  dedupeKey?: string;
}

interface PreferenceRow {
  category: string;
  in_app: boolean;
  email: boolean;
  push: boolean;
}

function defaultPreference(category: NotificationCategory): { inApp: boolean; email: boolean; push: boolean } {
  if (category === "marketing") return { inApp: false, email: false, push: false };
  if (category === "community") return { inApp: true, email: false, push: true };
  return { inApp: true, email: true, push: true };
}

export async function getNotificationPreferences(accountId: string) {
  const rows = await q<PreferenceRow>("SELECT category, in_app, email, push FROM notification_preferences WHERE account_id = $1", [
    accountId,
  ]);
  const byCategory = new Map(rows.map((r) => [r.category, r]));
  return NOTIFICATION_CATEGORIES.map((c) => {
    const stored = byCategory.get(c.value);
    const fallback = defaultPreference(c.value);
    const mandatory = MANDATORY_NOTIFICATION_CATEGORIES.includes(c.value);
    return {
      category: c.value,
      label: c.label,
      description: c.description,
      mandatory,
      inApp: mandatory ? true : (stored?.in_app ?? fallback.inApp),
      email: mandatory ? true : (stored?.email ?? fallback.email),
      push: stored?.push ?? fallback.push,
    };
  });
}

export async function setNotificationPreferences(
  actor: Actor,
  preferences: Array<{ category: NotificationCategory; inApp: boolean; email: boolean; push: boolean }>,
): Promise<void> {
  for (const pref of preferences) {
    const mandatory = MANDATORY_NOTIFICATION_CATEGORIES.includes(pref.category);
    await exec(
      `INSERT INTO notification_preferences (account_id, category, in_app, email, push)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (account_id, category) DO UPDATE SET in_app = EXCLUDED.in_app, email = EXCLUDED.email, push = EXCLUDED.push`,
      [actor.accountId, pref.category, mandatory ? true : pref.inApp, mandatory ? true : pref.email, pref.push],
    );
  }
}

export async function notify(input: NotifyInput): Promise<void> {
  const stored = await maybeOne<PreferenceRow>(
    "SELECT category, in_app, email, push FROM notification_preferences WHERE account_id = $1 AND category = $2",
    [input.accountId, input.category],
  );
  const fallback = defaultPreference(input.category);
  const mandatory = MANDATORY_NOTIFICATION_CATEGORIES.includes(input.category);
  const inApp = mandatory || (stored?.in_app ?? fallback.inApp);
  const email = mandatory || (stored?.email ?? fallback.email);
  const push = stored?.push ?? fallback.push;
  if (!inApp && !email && !push) return;

  const row = await maybeOne<{ id: string }>(
    `INSERT INTO notifications (account_id, category, title, body, link, dedupe_key, wants_email, wants_push, read_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CASE WHEN $9 THEN NULL ELSE now() END)
     ON CONFLICT (account_id, dedupe_key) DO NOTHING
     RETURNING id`,
    [input.accountId, input.category, input.title, input.body, input.link ?? null, input.dedupeKey ?? null, email, push, inApp],
  );
  if (row && email) {
    afterCommit(async () => {
      await deliverNotificationEmail(row.id);
    });
  }
}

export async function notifyMany(accountIds: readonly string[], input: Omit<NotifyInput, "accountId">): Promise<void> {
  for (const accountId of new Set(accountIds)) {
    await notify({ ...input, accountId });
  }
}

/** Sends the email for one notification. Safe to call more than once. */
export async function deliverNotificationEmail(notificationId: string): Promise<boolean> {
  const claimed = await maybeOne<{ title: string; body: string; link: string | null; email: string; status: string }>(
    `UPDATE notifications n
        SET delivery_attempts = delivery_attempts + 1
       FROM accounts a
      WHERE n.id = $1 AND a.id = n.account_id AND n.wants_email AND n.emailed_at IS NULL AND n.delivery_attempts < 5
      RETURNING n.title, n.body, n.link, a.email, a.status`,
    [notificationId],
  );
  if (!claimed) return false;
  if (claimed.status === "closed") {
    await exec("UPDATE notifications SET emailed_at = now() WHERE id = $1", [notificationId]);
    return false;
  }
  try {
    await sendMail({
      to: claimed.email,
      subject: claimed.title,
      text: `${claimed.body}\n\n${claimed.link ? `Open AfterClass: ${appLink(claimed.link)}\n\n` : ""}You can change which emails you get in Settings → Notifications.`,
      template: "notification",
    });
    await exec("UPDATE notifications SET emailed_at = now() WHERE id = $1", [notificationId]);
    return true;
  } catch (error) {
    console.error("[notify] email delivery failed", (error as Error).message);
    return false;
  }
}

/** Worker sweep: retry notification emails that did not go out with their transaction. */
export async function deliverPendingNotificationEmails(limit = 50): Promise<number> {
  const rows = await q<{ id: string }>(
    `SELECT id FROM notifications
      WHERE wants_email AND emailed_at IS NULL AND delivery_attempts < 5 AND created_at > now() - interval '2 days'
      ORDER BY created_at LIMIT $1`,
    [limit],
  );
  let sent = 0;
  for (const row of rows) {
    if (await deliverNotificationEmail(row.id)) sent += 1;
  }
  return sent;
}

export interface NotificationView {
  id: string;
  category: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export async function listNotifications(actor: Actor, page: { limit: number; offset: number }): Promise<NotificationView[]> {
  return q<NotificationView>(
    `SELECT id, category, title, body, link, read_at, created_at
       FROM notifications WHERE account_id = $1
      ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
    [actor.accountId, page.limit, page.offset],
  );
}

export async function unreadNotificationCount(accountId: string): Promise<number> {
  const row = await maybeOne<{ n: number }>(
    "SELECT count(*)::int AS n FROM notifications WHERE account_id = $1 AND read_at IS NULL",
    [accountId],
  );
  return row?.n ?? 0;
}

export async function markNotificationRead(actor: Actor, id: string): Promise<void> {
  await exec("UPDATE notifications SET read_at = now() WHERE id = $1 AND account_id = $2 AND read_at IS NULL", [id, actor.accountId]);
}

export async function markAllNotificationsRead(actor: Actor): Promise<void> {
  await exec("UPDATE notifications SET read_at = now() WHERE account_id = $1 AND read_at IS NULL", [actor.accountId]);
}

export async function registerPushToken(actor: Actor, token: string, platform: "ios" | "android"): Promise<void> {
  await exec(
    `INSERT INTO push_tokens (token, account_id, platform, session_id) VALUES ($1, $2, $3, $4)
     ON CONFLICT (token) DO UPDATE SET account_id = EXCLUDED.account_id, platform = EXCLUDED.platform,
       session_id = EXCLUDED.session_id, revoked_at = NULL`,
    [token, actor.accountId, platform, actor.sessionId],
  );
}

export async function revokePushTokensForSession(sessionId: string): Promise<void> {
  await exec("UPDATE push_tokens SET revoked_at = now() WHERE session_id = $1 AND revoked_at IS NULL", [sessionId]);
}
