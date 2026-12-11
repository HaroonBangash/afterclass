/**
 * Identity: one unified account system for students, talent and partner staff,
 * with separate MFA-protected staff identities (AUTH-01…08).
 */
import {
  AppError,
  CURRENT_POLICY_VERSIONS,
  POLICY_KEYS,
  conflict,
  forbidden,
  invalid,
  notFound,
  type LoginInput,
  type ProfileUpdateInput,
  type RegisterInput,
  type StaffRole,
} from "@afterclass/core";
import { loadConfig } from "../config";
import { loadActor, requireActive, type Actor } from "../context";
import {
  decryptSecret,
  dummyPasswordHash,
  encryptSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashPassword,
  passwordNeedsRehash,
  passwordProblem,
  randomToken,
  sha256Hex,
  totpUri,
  verifyPassword,
  verifyTotp,
} from "../crypto";
import { exec, maybeOne, one, q, tx } from "../db";
import { appLink, sendMail } from "../mail";
import { revokePushTokensForSession } from "../notify";
import { audit, emit, rateLimit, rateLimitExceeded } from "../platform";

export interface RequestMeta {
  ip?: string | null;
  userAgent?: string | null;
}

function ipHash(ip: string | null | undefined): string | null {
  if (!ip) return null;
  return sha256Hex(`${loadConfig().ipHashSalt}:${ip}`).slice(0, 32);
}

async function issueToken(accountId: string, purpose: "email_verify" | "password_reset" | "staff_invite", ttlHours: number): Promise<string> {
  const token = randomToken(32);
  // A new token supersedes older unused ones for the same purpose.
  await exec("UPDATE auth_tokens SET used_at = now() WHERE account_id = $1 AND purpose = $2 AND used_at IS NULL", [accountId, purpose]);
  await exec(
    "INSERT INTO auth_tokens (account_id, purpose, token_hash, expires_at) VALUES ($1, $2, $3, now() + make_interval(hours => $4))",
    [accountId, purpose, sha256Hex(token), ttlHours],
  );
  return token;
}

async function consumeToken(token: string, purpose: string): Promise<string> {
  const row = await maybeOne<{ account_id: string }>(
    `UPDATE auth_tokens SET used_at = now()
      WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
      RETURNING account_id`,
    [sha256Hex(token), purpose],
  );
  if (!row) throw invalid("That link is invalid or has expired. Request a new one.");
  return row.account_id;
}

/* ───────────── Registration and verification ───────────── */

/**
 * Creates a member account. The response is identical whether or not the
 * email is already registered, so the form cannot be used to discover who has
 * an account; an existing owner is told by email instead.
 */
export async function register(input: RegisterInput, meta: RequestMeta = {}): Promise<{ ok: true }> {
  await rateLimit(`register:ip:${ipHash(meta.ip) ?? "unknown"}`, 10, 3600);
  const problem = passwordProblem(input.password, { email: input.email, displayName: input.displayName });
  if (problem) throw invalid(problem, { password: problem });

  const existing = await maybeOne<{ id: string; status: string }>("SELECT id, status FROM accounts WHERE email = $1", [input.email]);
  if (existing) {
    // Spend comparable time, then notify the real owner rather than the requester.
    await hashPassword(input.password);
    // The notice goes to someone who did not ask for it, so it is capped per address:
    // the form must not become a way to fill a stranger's inbox.
    const noticeBucket = `register:notice:${sha256Hex(input.email).slice(0, 24)}`;
    const alreadyNotified = await rateLimitExceeded(noticeBucket, 2, 86_400);
    if (existing.status !== "closed" && !alreadyNotified) {
      await rateLimit(noticeBucket, 2, 86_400).catch(() => undefined);
      await sendMail({
        to: input.email,
        subject: "You already have an AfterClass account",
        text: `Someone tried to register with this email address, but you already have an account.\n\nIf that was you, sign in here: ${appLink("/login")}\nIf you have forgotten your password you can reset it: ${appLink("/forgot-password")}\n\nIf it was not you, no action is needed.`,
        template: "register_existing",
      });
    }
    return { ok: true };
  }

  const passwordHash = await hashPassword(input.password);
  await tx(async () => {
    const account = await one<{ id: string }>(
      `INSERT INTO accounts (kind, email, password_hash, display_name, adult_confirmed_at, age_assurance_method,
                             marketing_consent, marketing_consent_at, analytics_consent, attribution, avatar_hue)
       VALUES ('member', $1, $2, $3, now(), 'self_declared_dob', $4, CASE WHEN $4 THEN now() END, $5, $6, floor(random() * 6))
       RETURNING id`,
      [
        input.email,
        passwordHash,
        input.displayName,
        input.marketingConsent,
        input.analyticsConsent,
        // Campaign attribution is only kept when the person consented to analytics (GROW-01).
        input.analyticsConsent && input.attribution ? JSON.stringify(input.attribution) : null,
      ],
    );
    // D-044: an account is a client (hires) or an expert (works), never both.
    if (input.roleIntent !== "talent") {
      await exec("INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'student', 'approved')", [account.id]);
    } else {
      // An intent, not an approval: the role stays pending until a verifier decides (AUTH-03).
      await exec("INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'talent', 'pending')", [account.id]);
      await exec("INSERT INTO talent_profiles (account_id, display_name, verification_status) VALUES ($1, $2, 'draft')", [
        account.id,
        input.displayName,
      ]);
    }
    for (const key of POLICY_KEYS) {
      await exec("INSERT INTO policy_acceptances (account_id, policy_key, version) VALUES ($1, $2, $3)", [
        account.id,
        key,
        CURRENT_POLICY_VERSIONS[key],
      ]);
    }
    const token = await issueToken(account.id, "email_verify", 48);
    await audit({ actor: null, actorKind: "system", action: "account.registered", objectType: "account", objectId: account.id, metadata: { role_intent: input.roleIntent } });
    await emit("account.registered", { type: "account", id: account.id }, {
      account_id: account.id,
      role_intent: input.roleIntent,
      marketing_consent: input.marketingConsent,
    });
    await sendMail({
      to: input.email,
      subject: "Confirm your email for AfterClass",
      text: `Welcome to AfterClass, ${input.displayName}.\n\nConfirm your email address to post learning requests, join discussions and book sessions:\n${appLink(`/verify-email?token=${token}`)}\n\nThis link works once and expires in 48 hours. If you did not register, you can ignore this email.`,
      template: "email_verify",
    });
  });
  return { ok: true };
}

/**
 * Single-use links are long random values, so guessing is hopeless; this only stops a client
 * hammering the endpoints. Only failed attempts from a known address are counted, so a shared
 * or unknown address can never lock other people out of confirming their email.
 */
async function withTokenAttemptLimit<T>(meta: RequestMeta, attempt: () => Promise<T>): Promise<T> {
  const address = ipHash(meta.ip);
  if (!address) return attempt();
  const bucket = `token:ip:${address}`;
  if (await rateLimitExceeded(bucket, 30, 900)) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a little and try again.");
  }
  try {
    return await attempt();
  } catch (error) {
    if (error instanceof AppError && error.code === "VALIDATION") await rateLimit(bucket, 30, 900).catch(() => undefined);
    throw error;
  }
}

export async function verifyEmail(token: string, meta: RequestMeta = {}): Promise<{ accountId: string }> {
  return withTokenAttemptLimit(meta, () => verifyEmailToken(token));
}

async function verifyEmailToken(token: string): Promise<{ accountId: string }> {
  return tx(async () => {
    const accountId = await consumeToken(token, "email_verify");
    await exec("UPDATE accounts SET email_verified_at = coalesce(email_verified_at, now()), updated_at = now() WHERE id = $1", [accountId]);
    await audit({ actor: null, actorKind: "system", action: "account.email_verified", objectType: "account", objectId: accountId });
    await emit("account.email_verified", { type: "account", id: accountId }, { account_id: accountId });
    return { accountId };
  });
}

export async function resendVerification(actor: Actor): Promise<void> {
  if (actor.emailVerified) return;
  await rateLimit(`verify-resend:${actor.accountId}`, 3, 3600);
  const token = await issueToken(actor.accountId, "email_verify", 48);
  await sendMail({
    to: actor.email,
    subject: "Confirm your email for AfterClass",
    text: `Here is a fresh link to confirm your email address:\n${appLink(`/verify-email?token=${token}`)}\n\nIt works once and expires in 48 hours.`,
    template: "email_verify",
  });
}

/* ───────────── Sessions ───────────── */

export interface SessionGrant {
  token: string;
  sessionId: string;
  expiresAt: string;
  accountId: string;
  kind: "member" | "staff";
  /** True when a second factor must be completed before the session is usable. */
  mfaRequired: boolean;
  /** True for staff who have not yet enrolled a second factor. */
  mfaEnrolmentRequired: boolean;
}

export async function login(input: LoginInput, meta: RequestMeta = {}): Promise<SessionGrant> {
  await rateLimit(`login:ip:${ipHash(meta.ip) ?? "unknown"}`, 40, 900);
  // Only failed attempts count against the address, so signing in successfully never locks a member out.
  const emailBucket = `login:email:${sha256Hex(input.email).slice(0, 24)}`;
  if (await rateLimitExceeded(emailBucket, 8, 900)) {
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a little and try again.");
  }

  const account = await maybeOne<{ id: string; kind: "member" | "staff"; password_hash: string; status: string; mfa: boolean }>(
    `SELECT a.id, a.kind, a.password_hash, a.status,
            EXISTS (SELECT 1 FROM mfa_factors m WHERE m.account_id = a.id AND m.confirmed_at IS NOT NULL) AS mfa
       FROM accounts a WHERE a.email = $1 AND a.deleted_at IS NULL`,
    [input.email],
  );
  const valid = await verifyPassword(input.password, account?.password_hash ?? (await dummyPasswordHash()));
  if (!account || !valid || account.status === "closed") {
    if (account) {
      await audit({ actor: null, actorKind: account.kind, action: "session.login_failed", objectType: "account", objectId: account.id, metadata: { client: input.client } });
    }
    await rateLimit(emailBucket, 8, 900);
    throw new AppError("UNAUTHENTICATED", "That email and password do not match.");
  }
  if (account.kind === "staff" && input.client === "mobile") {
    throw forbidden("The operations console is available on the web only.");
  }
  if (input.as && account.kind === "member") {
    // Only reached with the right password, so it reveals nothing to someone guessing.
    const expert = await maybeOne("SELECT 1 FROM talent_profiles WHERE account_id = $1", [account.id]);
    if (input.as === "expert" && !expert) throw new AppError("CONFLICT", "This is a client account. Choose “Sign in as a client”.");
    if (input.as === "client" && expert) throw new AppError("CONFLICT", "This is an expert account. Choose “Sign in as an expert”.");
  }

  if (passwordNeedsRehash(account.password_hash)) {
    await exec("UPDATE accounts SET password_hash = $2 WHERE id = $1", [account.id, await hashPassword(input.password)]);
  }

  const config = loadConfig();
  const token = randomToken(32);
  const ttlHours = account.kind === "staff" ? config.session.staffTtlHours : config.session.ttlDays * 24;
  const session = await one<{ id: string; expires_at: string }>(
    `INSERT INTO auth_sessions (account_id, token_hash, client, device_label, user_agent, ip_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + make_interval(hours => $7))
     RETURNING id, expires_at`,
    [account.id, sha256Hex(token), input.client, input.deviceLabel ?? null, (meta.userAgent ?? "").slice(0, 300) || null, ipHash(meta.ip), ttlHours],
  );
  await exec("UPDATE accounts SET last_login_at = now() WHERE id = $1", [account.id]);
  await audit({ actor: null, actorKind: account.kind, action: "session.created", objectType: "account", objectId: account.id, metadata: { client: input.client } });

  return {
    token,
    sessionId: session.id,
    expiresAt: session.expires_at,
    accountId: account.id,
    kind: account.kind,
    mfaRequired: account.mfa,
    mfaEnrolmentRequired: account.kind === "staff" && !account.mfa,
  };
}

/** Resolves a bearer/cookie token to an actor, or null. */
export async function authenticate(token: string | null | undefined): Promise<Actor | null> {
  if (!token || token.length < 20 || token.length > 200) return null;
  const session = await maybeOne<{ id: string; account_id: string; client: "web" | "mobile"; mfa_verified_at: string | null; stale: boolean }>(
    `SELECT id, account_id, client, mfa_verified_at, last_seen_at < now() - interval '5 minutes' AS stale
       FROM auth_sessions
      WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [sha256Hex(token)],
  );
  if (!session) return null;
  if (session.stale) {
    await exec("UPDATE auth_sessions SET last_seen_at = now() WHERE id = $1", [session.id]);
  }
  return loadActor(session.account_id, { id: session.id, client: session.client, mfaVerifiedAt: session.mfa_verified_at });
}

export async function logout(actor: Actor): Promise<void> {
  if (!actor.sessionId) return;
  await exec("UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL", [actor.sessionId]);
  await revokePushTokensForSession(actor.sessionId);
}

export interface SessionView {
  id: string;
  client: string;
  device_label: string | null;
  user_agent: string | null;
  created_at: string;
  last_seen_at: string;
  expires_at: string;
  current: boolean;
}

export async function listSessions(actor: Actor): Promise<SessionView[]> {
  return q<SessionView>(
    `SELECT id, client, device_label, user_agent, created_at, last_seen_at, expires_at, id = $2 AS current
       FROM auth_sessions
      WHERE account_id = $1 AND revoked_at IS NULL AND expires_at > now()
      ORDER BY last_seen_at DESC`,
    [actor.accountId, actor.sessionId],
  );
}

export async function revokeSession(actor: Actor, sessionId: string): Promise<void> {
  const changed = await exec("UPDATE auth_sessions SET revoked_at = now() WHERE id = $1 AND account_id = $2 AND revoked_at IS NULL", [
    sessionId,
    actor.accountId,
  ]);
  if (changed === 0) throw notFound();
  await revokePushTokensForSession(sessionId);
  await audit({ actor, action: "session.revoked", objectType: "session", objectId: sessionId });
}

export async function revokeAllSessions(accountId: string, exceptSessionId: string | null = null): Promise<void> {
  await exec("UPDATE auth_sessions SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL AND id IS DISTINCT FROM $2", [
    accountId,
    exceptSessionId,
  ]);
  await exec(
    "UPDATE push_tokens SET revoked_at = now() WHERE account_id = $1 AND revoked_at IS NULL AND session_id IS DISTINCT FROM $2",
    [accountId, exceptSessionId],
  );
}

/* ───────────── Passwords ───────────── */

export async function requestPasswordReset(email: string, meta: RequestMeta = {}): Promise<{ ok: true }> {
  await rateLimit(`pwreset:ip:${ipHash(meta.ip) ?? "unknown"}`, 10, 3600);
  await rateLimit(`pwreset:email:${sha256Hex(email).slice(0, 24)}`, 3, 3600);
  const account = await maybeOne<{ id: string; display_name: string }>(
    "SELECT id, display_name FROM accounts WHERE email = $1 AND status <> 'closed' AND deleted_at IS NULL",
    [email],
  );
  if (account) {
    const token = await issueToken(account.id, "password_reset", 1);
    await sendMail({
      to: email,
      subject: "Reset your AfterClass password",
      text: `We received a request to reset your password.\n\nChoose a new one here:\n${appLink(`/reset-password?token=${token}`)}\n\nThis link works once and expires in 1 hour. If you did not ask for it, you can ignore this email — your password has not changed.`,
      template: "password_reset",
    });
    await audit({ actor: null, actorKind: "system", action: "password.reset_requested", objectType: "account", objectId: account.id });
  }
  // Same answer either way.
  return { ok: true };
}

export async function resetPassword(token: string, newPassword: string, meta: RequestMeta = {}): Promise<void> {
  return withTokenAttemptLimit(meta, () => resetPasswordWithToken(token, newPassword));
}

async function resetPasswordWithToken(token: string, newPassword: string): Promise<void> {
  await tx(async () => {
    const accountId = await consumeToken(token, "password_reset");
    const account = await one<{ email: string }>("SELECT email FROM accounts WHERE id = $1", [accountId]);
    const problem = passwordProblem(newPassword, { email: account.email });
    if (problem) throw invalid(problem, { password: problem });
    await exec("UPDATE accounts SET password_hash = $2, updated_at = now() WHERE id = $1", [accountId, await hashPassword(newPassword)]);
    // Receiving the email proves control of the address.
    await exec("UPDATE accounts SET email_verified_at = coalesce(email_verified_at, now()) WHERE id = $1", [accountId]);
    await revokeAllSessions(accountId);
    await audit({ actor: null, actorKind: "system", action: "password.reset_completed", objectType: "account", objectId: accountId });
  });
}

export async function changePassword(actor: Actor, currentPassword: string, newPassword: string): Promise<void> {
  await rateLimit(`pwchange:${actor.accountId}`, 6, 900);
  const account = await one<{ password_hash: string }>("SELECT password_hash FROM accounts WHERE id = $1", [actor.accountId]);
  if (!(await verifyPassword(currentPassword, account.password_hash))) {
    throw invalid("Your current password is not right.", { currentPassword: "Your current password is not right." });
  }
  const problem = passwordProblem(newPassword, { email: actor.email });
  if (problem) throw invalid(problem, { newPassword: problem });
  await tx(async () => {
    await exec("UPDATE accounts SET password_hash = $2, updated_at = now() WHERE id = $1", [actor.accountId, await hashPassword(newPassword)]);
    await revokeAllSessions(actor.accountId, actor.sessionId);
    await audit({ actor, action: "password.changed", objectType: "account", objectId: actor.accountId });
  });
}

/* ───────────── Multi-factor authentication ───────────── */

export async function beginMfaEnrolment(actor: Actor): Promise<{ secret: string; uri: string }> {
  if (actor.mfaEnrolled) throw conflict("Two-step verification is already set up on this account.");
  const secret = generateTotpSecret();
  await exec(
    `INSERT INTO mfa_factors (account_id, secret_encrypted) VALUES ($1, $2)
     ON CONFLICT (account_id) DO UPDATE SET secret_encrypted = EXCLUDED.secret_encrypted, confirmed_at = NULL, last_used_step = NULL`,
    [actor.accountId, encryptSecret(secret)],
  );
  return { secret, uri: totpUri(secret, actor.email) };
}

export async function confirmMfaEnrolment(actor: Actor, code: string): Promise<{ recoveryCodes: string[] }> {
  await rateLimit(`mfa:${actor.accountId}`, 8, 600);
  return tx(async () => {
    const factor = await maybeOne<{ secret_encrypted: string; confirmed_at: string | null }>(
      "SELECT secret_encrypted, confirmed_at FROM mfa_factors WHERE account_id = $1 FOR UPDATE",
      [actor.accountId],
    );
    if (!factor) throw conflict("Start two-step verification set-up first.");
    if (factor.confirmed_at) throw conflict("Two-step verification is already set up on this account.");
    const step = verifyTotp(decryptSecret(factor.secret_encrypted), code.trim(), null);
    if (step === null) throw invalid("That code is not right. Check the time on your device and try again.", { code: "Incorrect code" });
    await exec("UPDATE mfa_factors SET confirmed_at = now(), last_used_step = $2 WHERE account_id = $1", [actor.accountId, step]);
    const recoveryCodes = generateRecoveryCodes();
    await exec("DELETE FROM mfa_recovery_codes WHERE account_id = $1", [actor.accountId]);
    for (const recovery of recoveryCodes) {
      await exec("INSERT INTO mfa_recovery_codes (account_id, code_hash) VALUES ($1, $2)", [actor.accountId, sha256Hex(recovery)]);
    }
    if (actor.sessionId) await exec("UPDATE auth_sessions SET mfa_verified_at = now() WHERE id = $1", [actor.sessionId]);
    await audit({ actor, action: "mfa.enrolled", objectType: "account", objectId: actor.accountId });
    return { recoveryCodes };
  });
}

export async function verifyMfa(actor: Actor, code: string): Promise<void> {
  await rateLimit(`mfa:${actor.accountId}`, 8, 600);
  if (!actor.sessionId) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  await tx(async () => {
    const factor = await maybeOne<{ secret_encrypted: string; last_used_step: number | null }>(
      "SELECT secret_encrypted, last_used_step FROM mfa_factors WHERE account_id = $1 AND confirmed_at IS NOT NULL FOR UPDATE",
      [actor.accountId],
    );
    if (!factor) throw conflict("Two-step verification is not set up on this account.");
    const trimmed = code.trim().toLowerCase();
    if (/^\d{6}$/.test(trimmed)) {
      const step = verifyTotp(decryptSecret(factor.secret_encrypted), trimmed, factor.last_used_step);
      if (step === null) throw invalid("That code is not right or has already been used.", { code: "Incorrect code" });
      await exec("UPDATE mfa_factors SET last_used_step = $2 WHERE account_id = $1", [actor.accountId, step]);
    } else {
      const used = await exec(
        "UPDATE mfa_recovery_codes SET used_at = now() WHERE account_id = $1 AND code_hash = $2 AND used_at IS NULL",
        [actor.accountId, sha256Hex(trimmed)],
      );
      if (used === 0) throw invalid("That recovery code is not valid.", { code: "Incorrect code" });
      await audit({ actor, action: "mfa.recovery_code_used", objectType: "account", objectId: actor.accountId });
    }
    await exec("UPDATE auth_sessions SET mfa_verified_at = now() WHERE id = $1", [actor.sessionId]);
  });
}

/** Members may switch MFA off again with their password. Staff cannot (AUTH-07). */
export async function disableMfa(actor: Actor, password: string): Promise<void> {
  if (actor.kind === "staff") throw forbidden("Staff accounts must keep two-step verification on.");
  await rateLimit(`pwcheck:${actor.accountId}`, 6, 900);
  const account = await one<{ password_hash: string }>("SELECT password_hash FROM accounts WHERE id = $1", [actor.accountId]);
  if (!(await verifyPassword(password, account.password_hash))) throw invalid("Your password is not right.", { password: "Incorrect password" });
  await tx(async () => {
    await exec("DELETE FROM mfa_recovery_codes WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM mfa_factors WHERE account_id = $1", [actor.accountId]);
    await audit({ actor, action: "mfa.disabled", objectType: "account", objectId: actor.accountId });
  });
}

/* ───────────── Profile, consent, deletion ───────────── */

export interface ProfileView {
  id: string;
  email: string;
  display_name: string;
  bio: string;
  country: string | null;
  timezone: string;
  study_level: string | null;
  institution: string | null;
  avatar_hue: number;
  marketing_consent: boolean;
  analytics_consent: boolean;
  email_verified_at: string | null;
  created_at: string;
  interests: string[];
  mfa_enabled: boolean;
}

export async function getProfile(actor: Actor): Promise<ProfileView> {
  const row = await one<Omit<ProfileView, "interests" | "mfa_enabled">>(
    `SELECT id, email, display_name, bio, country, timezone, study_level, institution, avatar_hue,
            marketing_consent, analytics_consent, email_verified_at, created_at
       FROM accounts WHERE id = $1`,
    [actor.accountId],
  );
  const interests = await q<{ slug: string }>(
    "SELECT s.slug FROM account_interests i JOIN subjects s ON s.id = i.subject_id WHERE i.account_id = $1 ORDER BY s.name",
    [actor.accountId],
  );
  return { ...row, interests: interests.map((i) => i.slug), mfa_enabled: actor.mfaEnrolled };
}

export async function updateProfile(actor: Actor, input: ProfileUpdateInput): Promise<void> {
  requireActive(actor);
  await tx(async () => {
    await exec(
      `UPDATE accounts SET display_name = $2, bio = $3, country = $4, timezone = coalesce($5, timezone),
              study_level = $6, institution = $7, updated_at = now()
        WHERE id = $1`,
      [actor.accountId, input.displayName, input.bio ?? "", input.country ?? null, input.timezone ?? null, input.studyLevel ?? null, input.institution ?? null],
    );
    await exec("DELETE FROM account_interests WHERE account_id = $1", [actor.accountId]);
    if (input.interests.length > 0) {
      await exec(
        "INSERT INTO account_interests (account_id, subject_id) SELECT $1, id FROM subjects WHERE slug = ANY($2::text[]) AND enabled",
        [actor.accountId, input.interests],
      );
    }
  });
}

/** Marketing and analytics consent are separate from transactional notices (AUTH-04). */
export async function updateConsent(actor: Actor, input: { marketingConsent: boolean; analyticsConsent: boolean }): Promise<void> {
  await exec(
    `UPDATE accounts SET marketing_consent = $2,
            marketing_consent_at = CASE WHEN $2 AND NOT marketing_consent THEN now() WHEN NOT $2 THEN NULL ELSE marketing_consent_at END,
            analytics_consent = $3,
            attribution = CASE WHEN $3 THEN attribution ELSE NULL END,
            updated_at = now()
      WHERE id = $1`,
    [actor.accountId, input.marketingConsent, input.analyticsConsent],
  );
  await audit({ actor, action: "consent.updated", objectType: "account", objectId: actor.accountId, metadata: { marketing: input.marketingConsent, analytics: input.analyticsConsent } });
}

/**
 * Account deletion (SAFE-03). Personal data is erased immediately; records the
 * business must keep (bookings, invoices, ledger, audit) remain, detached from
 * any identifying detail. Deletion is refused while money or a live booking
 * still depends on the account.
 */
export async function deleteAccount(actor: Actor, password: string, reason?: string): Promise<void> {
  if (actor.kind === "staff") throw forbidden("Staff accounts are removed by an administrator.");
  await rateLimit(`pwcheck:${actor.accountId}`, 6, 900);
  const account = await one<{ password_hash: string }>("SELECT password_hash FROM accounts WHERE id = $1", [actor.accountId]);
  if (!(await verifyPassword(password, account.password_hash))) throw invalid("Your password is not right.", { password: "Incorrect password" });

  await tx(async () => {
    const blockers = await one<{ live_bookings: number; open_cases: number; unpaid: number; owned_orgs: number }>(
      `SELECT
         (SELECT count(*)::int FROM bookings b WHERE (b.buyer_id = $1 OR b.talent_id = $1)
            AND b.state IN ('awaiting_payment','confirmed','scheduled','in_progress','completion_pending','disputed')) AS live_bookings,
         (SELECT count(*)::int FROM financial_cases c JOIN bookings b ON b.id = c.booking_id
           WHERE (b.buyer_id = $1 OR b.talent_id = $1) AND c.state IN ('open','investigating')) AS open_cases,
         (SELECT count(*)::int FROM transfers t WHERE t.talent_id = $1 AND t.state IN ('eligible','held','pending','failed')) AS unpaid,
         (SELECT count(*)::int FROM memberships m WHERE m.account_id = $1 AND m.role = 'owner' AND m.status = 'active'
            AND EXISTS (SELECT 1 FROM memberships o WHERE o.org_id = m.org_id AND o.account_id <> $1 AND o.status = 'active')) AS owned_orgs`,
      [actor.accountId],
    );
    const reasons: string[] = [];
    if (blockers.live_bookings > 0) reasons.push("you have bookings that are still in progress");
    if (blockers.open_cases > 0) reasons.push("a dispute or refund on one of your bookings is still open");
    if (blockers.unpaid > 0) reasons.push("you have earnings that have not been paid out yet");
    if (blockers.owned_orgs > 0) reasons.push("you own an organisation that still has other team members");
    if (reasons.length > 0) {
      await exec(
        "INSERT INTO deletion_requests (account_id, status, reason, retention_note) VALUES ($1, 'blocked', $2, $3)",
        [actor.accountId, reason ?? null, reasons.join("; ")],
      );
      throw conflict(`We cannot delete your account yet because ${reasons.join(", and ")}. Contact support if you need help.`);
    }

    const tombstone = `deleted-${actor.accountId}@deleted.invalid`;
    await exec(
      `UPDATE accounts SET email = $2, display_name = 'Deleted member', bio = '', institution = NULL, study_level = NULL,
              country = NULL, attribution = NULL, marketing_consent = false, marketing_consent_at = NULL, analytics_consent = false,
              password_hash = $3, status = 'closed', status_reason = 'Deleted at the member''s request', deleted_at = now(), updated_at = now()
        WHERE id = $1`,
      [actor.accountId, tombstone, `deleted$${randomToken(24)}`],
    );
    await exec("DELETE FROM account_interests WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM saved_talent WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM saved_posts WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM notification_preferences WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM notifications WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM group_members WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM mfa_recovery_codes WHERE account_id = $1", [actor.accountId]);
    await exec("DELETE FROM mfa_factors WHERE account_id = $1", [actor.accountId]);
    await exec("UPDATE memberships SET status = 'revoked', revoked_at = now() WHERE account_id = $1 AND status = 'active'", [actor.accountId]);
    await exec(
      `UPDATE talent_profiles SET display_name = 'Former specialist', headline = '', bio = '', qualifications = '', teaching_experience = '',
              verification_status = CASE WHEN verification_status = 'approved' THEN 'suspended' ELSE verification_status END, updated_at = now()
        WHERE account_id = $1`,
      [actor.accountId],
    );
    await exec("DELETE FROM talent_availability WHERE talent_id = $1", [actor.accountId]);
    await exec("DELETE FROM talent_portfolio_items WHERE talent_id = $1", [actor.accountId]);
    await exec("UPDATE service_listings SET state = 'archived', updated_at = now() WHERE talent_id = $1 AND state <> 'archived'", [actor.accountId]);
    await revokeAllSessions(actor.accountId);
    await exec(
      `INSERT INTO deletion_requests (account_id, status, reason, retention_note, processed_at)
       VALUES ($1, 'completed', $2, $3, now())`,
      [
        actor.accountId,
        reason ?? null,
        "Profile, contact details, preferences and sessions erased. Completed bookings, invoices, ledger entries and audit events retained without identifying details for statutory and dispute purposes.",
      ],
    );
    await audit({ actor, action: "account.deleted", objectType: "account", objectId: actor.accountId });
  });
}

/* ───────────── Staff identities ───────────── */

/**
 * Creates a separate staff identity. It is unusable until the invitee sets a
 * password from the emailed link and then enrols a second factor at first sign-in.
 */
export async function createStaffAccount(
  input: { email: string; displayName: string; roles: StaffRole[] },
  createdBy: Actor | null,
): Promise<{ accountId: string; inviteToken: string }> {
  return tx(async () => {
    const existing = await maybeOne<{ id: string }>("SELECT id FROM accounts WHERE email = $1", [input.email]);
    if (existing) throw conflict("An account with that email already exists. Staff identities must use a separate address.");
    const account = await one<{ id: string }>(
      `INSERT INTO accounts (kind, email, password_hash, display_name, email_verified_at, adult_confirmed_at, age_assurance_method)
       VALUES ('staff', $1, $2, $3, NULL, now(), 'staff_confirmed') RETURNING id`,
      [input.email, `invite$${randomToken(24)}`, input.displayName],
    );
    for (const role of new Set(input.roles)) {
      await exec("INSERT INTO account_roles (account_id, role, status, granted_by) VALUES ($1, $2, 'approved', $3)", [
        account.id,
        role,
        createdBy?.accountId ?? null,
      ]);
    }
    const inviteToken = await issueToken(account.id, "staff_invite", 72);
    await audit({
      actor: createdBy,
      actorKind: createdBy ? "staff" : "system",
      action: "staff.created",
      objectType: "account",
      objectId: account.id,
      metadata: { roles: input.roles },
    });
    await sendMail({
      to: input.email,
      subject: "Set up your AfterClass staff account",
      text: `You have been given an AfterClass operations account.\n\nSet your password here:\n${appLink(`/staff-invite?token=${inviteToken}`)}\n\nThe link works once and expires in 72 hours. You will be asked to set up two-step verification the first time you sign in.`,
      template: "staff_invite",
    });
    return { accountId: account.id, inviteToken };
  });
}

export async function acceptStaffInvite(token: string, password: string, meta: RequestMeta = {}): Promise<void> {
  return withTokenAttemptLimit(meta, () => acceptStaffInviteWithToken(token, password));
}

async function acceptStaffInviteWithToken(token: string, password: string): Promise<void> {
  await tx(async () => {
    const accountId = await consumeToken(token, "staff_invite");
    const account = await one<{ email: string }>("SELECT email FROM accounts WHERE id = $1 AND kind = 'staff'", [accountId]);
    const problem = passwordProblem(password, { email: account.email });
    if (problem) throw invalid(problem, { password: problem });
    await exec("UPDATE accounts SET password_hash = $2, email_verified_at = now(), updated_at = now() WHERE id = $1", [
      accountId,
      await hashPassword(password),
    ]);
    await audit({ actor: null, actorKind: "staff", action: "staff.invite_accepted", objectType: "account", objectId: accountId });
  });
}
