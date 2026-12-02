/**
 * Cross-cutting records written inside the same transaction as the change they
 * describe: audit events, lifecycle history, domain events (outbox), settings
 * and rate limits.
 */
import {
  AppError,
  DEFAULT_SETTINGS,
  EVENT_SCHEMA_VERSION,
  type DomainEventPayloads,
  type DomainEventType,
  type SettingKey,
} from "@afterclass/core";
import type { Actor, ActorKind } from "./context";
import { exec, maybeOne, q } from "./db";

/* ───────────── Audit ───────────── */

export interface AuditInput {
  actor: Actor | null;
  actorKind?: ActorKind;
  action: string;
  objectType: string;
  objectId: string;
  orgId?: string | null;
  reason?: string | null;
  /** Identifiers and outcome facts only. Never secrets, message bodies or evidence. */
  metadata?: Record<string, unknown>;
}

export async function audit(input: AuditInput): Promise<void> {
  await exec(
    `INSERT INTO audit_events (actor_id, actor_kind, org_id, action, object_type, object_id, reason, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      input.actor?.accountId ?? null,
      input.actorKind ?? input.actor?.kind ?? "system",
      input.orgId ?? null,
      input.action,
      input.objectType,
      input.objectId,
      input.reason ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );
}

/* ───────────── Lifecycle history ───────────── */

export async function recordTransition(input: {
  objectType: "request" | "proposal" | "booking" | "payment" | "transfer" | "organisation" | "talent" | "listing";
  objectId: string;
  from: string | null;
  to: string;
  actor: Actor | null;
  actorKind?: "member" | "staff" | "system" | "provider";
  reason?: string | null;
}): Promise<void> {
  await exec(
    `INSERT INTO state_transitions (object_type, object_id, from_state, to_state, actor_id, actor_kind, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      input.objectType,
      input.objectId,
      input.from,
      input.to,
      input.actor?.accountId ?? null,
      input.actorKind ?? input.actor?.kind ?? "system",
      input.reason ?? null,
    ],
  );
}

export interface TransitionRecord {
  from_state: string | null;
  to_state: string;
  actor_kind: string;
  actor_name: string | null;
  reason: string | null;
  created_at: string;
}

export async function listTransitions(objectType: string, objectId: string): Promise<TransitionRecord[]> {
  return q<TransitionRecord>(
    `SELECT s.from_state, s.to_state, s.actor_kind, s.reason, s.created_at,
            CASE WHEN s.actor_kind = 'staff' THEN 'AfterClass team' ELSE a.display_name END AS actor_name
       FROM state_transitions s LEFT JOIN accounts a ON a.id = s.actor_id
      WHERE s.object_type = $1 AND s.object_id = $2
      ORDER BY s.id`,
    [objectType, objectId],
  );
}

/* ───────────── Outbox ───────────── */

/**
 * Queues a domain event for the automation layer. `dedupeKey` makes emitting
 * idempotent: the same business fact is only ever queued once.
 */
export async function emit<T extends DomainEventType>(
  type: T,
  aggregate: { type: string; id: string },
  payload: DomainEventPayloads[T],
  options: { dedupeKey?: string; correlationId?: string | null } = {},
): Promise<void> {
  await exec(
    `INSERT INTO outbox (event_type, schema_version, aggregate_type, aggregate_id, dedupe_key, payload, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (dedupe_key) DO NOTHING`,
    [
      type,
      EVENT_SCHEMA_VERSION,
      aggregate.type,
      aggregate.id,
      options.dedupeKey ?? `${type}:${aggregate.id}`,
      JSON.stringify(payload),
      options.correlationId ?? null,
    ],
  );
}

/* ───────────── Settings ───────────── */

type SettingValue<K extends SettingKey> = (typeof DEFAULT_SETTINGS)[K] extends number
  ? number
  : (typeof DEFAULT_SETTINGS)[K] extends boolean
    ? boolean
    : string;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const row = await maybeOne<{ value: unknown }>("SELECT value FROM settings WHERE key = $1", [key]);
  const fallback = DEFAULT_SETTINGS[key];
  if (!row || typeof row.value !== typeof fallback) return fallback as SettingValue<K>;
  return row.value as SettingValue<K>;
}

export async function getAllSettings(): Promise<Record<SettingKey, string | number | boolean>> {
  const rows = await q<{ key: string; value: unknown }>("SELECT key, value FROM settings");
  const result = { ...DEFAULT_SETTINGS } as Record<SettingKey, string | number | boolean>;
  for (const row of rows) {
    if (row.key in DEFAULT_SETTINGS && typeof row.value === typeof DEFAULT_SETTINGS[row.key as SettingKey]) {
      result[row.key as SettingKey] = row.value as string | number | boolean;
    }
  }
  return result;
}

/* ───────────── Rate limiting ───────────── */

/**
 * Fixed-window limiter backed by PostgreSQL so it holds across app instances.
 * Throws RATE_LIMITED once `limit` is exceeded within `windowSeconds`.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<void> {
  const row = await maybeOne<{ hits: number }>(
    `INSERT INTO rate_limits (bucket, window_start, hits)
     VALUES ($1, to_timestamp(floor(extract(epoch FROM now()) / $2) * $2), 1)
     ON CONFLICT (bucket, window_start) DO UPDATE SET hits = rate_limits.hits + 1
     RETURNING hits`,
    [bucket, windowSeconds],
  );
  if (row && row.hits > limit) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a little and try again.");
  }
}

/** Reads the counter without incrementing it. */
export async function rateLimitExceeded(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const row = await maybeOne<{ hits: number }>(
    `SELECT hits FROM rate_limits
      WHERE bucket = $1 AND window_start = to_timestamp(floor(extract(epoch FROM now()) / $2) * $2)`,
    [bucket, windowSeconds],
  );
  return !!row && row.hits >= limit;
}

export async function pruneRateLimits(): Promise<number> {
  return exec("DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'");
}

/* ───────────── Small shared helpers ───────────── */

export interface Page {
  limit: number;
  offset: number;
}

export function clampPage(page?: Partial<Page>): Page {
  const limit = Math.min(Math.max(Math.trunc(page?.limit ?? 20), 1), 100);
  const offset = Math.min(Math.max(Math.trunc(page?.offset ?? 0), 0), 100_000);
  return { limit, offset };
}
