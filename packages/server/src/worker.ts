/**
 * Background work. One `runWorkerTick()` is safe to run concurrently on
 * several workers: every job claims rows with locks or relies on idempotent
 * updates. Each job is isolated so one failure does not stop the others.
 */
import { exec, q } from "./db";
import { autoReleaseTransfers, deliverProviderWebhooks, runReconciliation } from "./modules/payments";
import { advanceSessions, releaseAbandonedBookings } from "./modules/bookings";
import { dispatchOutbox, emitWeeklyMetricsReady } from "./modules/automation";
import { scanPendingFiles } from "./modules/files";
import { expireStaleMarketplaceItems } from "./modules/requests";
import { deliverPendingNotificationEmails } from "./notify";
import { pruneRateLimits } from "./platform";

export interface WorkerReport {
  [job: string]: unknown;
}

async function attempt<T>(report: WorkerReport, name: string, job: () => Promise<T>): Promise<void> {
  try {
    report[name] = await job();
  } catch (error) {
    report[name] = { error: (error as Error).message };
    console.error(`[worker] ${name} failed:`, (error as Error).message);
  }
}

/**
 * Sends queued push notifications through Expo's push service. Off unless
 * EXPO_PUSH_ENABLED=1. Not yet exercised against the live service — see
 * docs/TESTING_REPORT.md.
 */
export async function deliverPendingPushes(limit = 100): Promise<number> {
  if (process.env.EXPO_PUSH_ENABLED !== "1") return 0;
  const rows = await q<{ id: string; title: string; body: string; link: string | null; token: string }>(
    `SELECT n.id, n.title, n.body, n.link, t.token
       FROM notifications n JOIN push_tokens t ON t.account_id = n.account_id AND t.revoked_at IS NULL
      WHERE n.wants_push AND n.pushed_at IS NULL AND n.created_at > now() - interval '1 day'
      ORDER BY n.created_at LIMIT $1`,
    [limit],
  );
  if (rows.length === 0) return 0;
  const response = await fetch("https://exp.host/--/api/v2/push/send", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    // Titles and bodies are already generic (no private details), by construction in notify().
    body: JSON.stringify(rows.map((r) => ({ to: r.token, title: r.title, body: r.body, data: { link: r.link } }))),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Expo push service responded ${response.status}`);
  await exec("UPDATE notifications SET pushed_at = now() WHERE id = ANY($1::uuid[])", [[...new Set(rows.map((r) => r.id))]]);
  return rows.length;
}

let lastHourly = 0;
let lastDaily = 0;

export async function runWorkerTick(now: number = Date.now()): Promise<WorkerReport> {
  const report: WorkerReport = {};
  await attempt(report, "providerWebhooks", () => deliverProviderWebhooks());
  await attempt(report, "outbox", () => dispatchOutbox());
  await attempt(report, "marketplaceExpiry", () => expireStaleMarketplaceItems());
  await attempt(report, "abandonedBookings", () => releaseAbandonedBookings());
  await attempt(report, "sessions", () => advanceSessions());
  await attempt(report, "payoutAutoRelease", () => autoReleaseTransfers());
  await attempt(report, "notificationEmails", () => deliverPendingNotificationEmails());
  await attempt(report, "pushNotifications", () => deliverPendingPushes());
  await attempt(report, "fileScans", () => scanPendingFiles());
  if (now - lastHourly > 3_600_000) {
    lastHourly = now;
    await attempt(report, "rateLimitPrune", () => pruneRateLimits());
    await attempt(report, "weeklyMetrics", () => emitWeeklyMetricsReady(new Date(now)));
    await attempt(report, "sessionPrune", () => exec("DELETE FROM auth_sessions WHERE expires_at < now() - interval '30 days'"));
  }
  if (now - lastDaily > 86_400_000) {
    lastDaily = now;
    // Daily reconciliation against the provider (TAD-001 §06). Mismatches become finance exceptions.
    await attempt(report, "reconciliation", async () => {
      const result = await runReconciliation(null);
      return { mismatches: result.mismatches.length };
    });
  }
  return report;
}
