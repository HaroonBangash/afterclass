/**
 * AfterClass Talent: applications, professional profiles, availability,
 * portfolio, the service catalogue and expert discovery/ranking.
 *
 * Nothing in this module can make a specialist "verified": that only happens
 * through a staff decision in modules/verification.ts.
 */
import {
  CURRENT_POLICY_VERSIONS,
  AppError,
  conflict,
  forbidden,
  invalid,
  notFound,
  screenText,
  type ServiceListingInput,
  type TalentProfileInput,
} from "@afterclass/core";
import { requireActive, requireApprovedTalent, requireMember, requireVerified, type Actor } from "../context";
import { exec, maybeOne, one, q, tx } from "../db";
import { audit, clampPage, emit, recordTransition, type Page } from "../platform";

/* ───────────── Own profile ───────────── */

export interface TalentSkillView {
  slug: string;
  name: string;
  category: string;
  verified: boolean;
}

export interface PortfolioItemView {
  id: string;
  kind: string;
  title: string;
  organisation: string | null;
  description: string | null;
  start_year: number | null;
  end_year: number | null;
  verified: boolean;
}

export interface AvailabilitySlot {
  weekday: number;
  start_minute: number;
  end_minute: number;
}

export interface MyTalentProfile {
  account_id: string;
  display_name: string;
  headline: string;
  bio: string;
  qualifications: string;
  teaching_experience: string;
  languages: string[];
  hourly_rate_minor: number | null;
  currency: string;
  timezone: string;
  verification_status: string;
  verified_at: string | null;
  payout_ready: boolean;
  skills: TalentSkillView[];
  portfolio: PortfolioItemView[];
  availability: AvailabilitySlot[];
  latestCase: { id: string; status: string; decision_reason: string | null; submitted_at: string; decided_at: string | null } | null;
}

async function loadSkills(talentId: string, verifiedOnly = false): Promise<TalentSkillView[]> {
  return q<TalentSkillView>(
    `SELECT s.slug, s.name, c.name AS category, k.verified
       FROM talent_skills k JOIN subjects s ON s.id = k.subject_id JOIN subject_categories c ON c.id = s.category_id
      WHERE k.talent_id = $1 ${verifiedOnly ? "AND k.verified" : ""}
      ORDER BY c.sort_order, s.name`,
    [talentId],
  );
}

export async function getMyTalentProfile(actor: Actor): Promise<MyTalentProfile | null> {
  requireMember(actor);
  const profile = await maybeOne<Omit<MyTalentProfile, "skills" | "portfolio" | "availability" | "latestCase">>(
    `SELECT account_id, display_name, headline, bio, qualifications, teaching_experience, languages, hourly_rate_minor,
            currency, timezone, verification_status, verified_at, payout_ready
       FROM talent_profiles WHERE account_id = $1`,
    [actor.accountId],
  );
  if (!profile) return null;
  const [skills, portfolio, availability, latestCase] = await Promise.all([
    loadSkills(actor.accountId),
    q<PortfolioItemView>(
      "SELECT id, kind, title, organisation, description, start_year, end_year, verified FROM talent_portfolio_items WHERE talent_id = $1 ORDER BY kind, end_year DESC NULLS FIRST, created_at",
      [actor.accountId],
    ),
    q<AvailabilitySlot>("SELECT weekday, start_minute, end_minute FROM talent_availability WHERE talent_id = $1 ORDER BY weekday, start_minute", [
      actor.accountId,
    ]),
    maybeOne<NonNullable<MyTalentProfile["latestCase"]>>(
      "SELECT id, status, decision_reason, submitted_at, decided_at FROM verification_cases WHERE account_id = $1 ORDER BY submitted_at DESC LIMIT 1",
      [actor.accountId],
    ),
  ]);
  return { ...profile, skills, portfolio, availability, latestCase };
}

/** D-044: client accounts cannot turn into expert accounts; experts sign up separately. */
function requireExpertAccount(actor: Actor): void {
  if (actor.accountType === "client") {
    throw forbidden("This is a client account. To offer your services, create a separate expert account with another email address.");
  }
}

/** An expert account starts its profile here. The role stays pending until verified. */
export async function startTalentApplication(actor: Actor): Promise<void> {
  requireMember(actor);
  requireVerified(actor);
  requireExpertAccount(actor);
  await tx(async () => {
    await exec(
      "INSERT INTO talent_profiles (account_id, display_name, verification_status, timezone) VALUES ($1, $2, 'draft', $3) ON CONFLICT (account_id) DO NOTHING",
      [actor.accountId, actor.displayName, actor.timezone],
    );
    await exec(
      "INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'talent', 'pending') ON CONFLICT (account_id, role) DO NOTHING",
      [actor.accountId],
    );
  });
}

export async function saveTalentProfile(actor: Actor, input: TalentProfileInput): Promise<void> {
  requireMember(actor);
  requireExpertAccount(actor);
  requireActive(actor);
  const screening = screenText("listing", input.headline, input.bio);
  if (screening.verdict === "likely_prohibited") {
    throw new AppError("POLICY_REVIEW", "Your profile describes a service AfterClass does not allow. Please revise the highlighted wording.", {
      details: screening,
    });
  }
  await tx(async () => {
    const current = await maybeOne<{ verification_status: string; qualifications: string }>(
      "SELECT verification_status, qualifications FROM talent_profiles WHERE account_id = $1 FOR UPDATE",
      [actor.accountId],
    );
    if (!current) throw conflict("Start a talent application first.");
    if (current.verification_status === "suspended") throw forbidden("Your talent profile is suspended and cannot be edited.");
    await exec(
      `UPDATE talent_profiles SET display_name = $2, headline = $3, bio = $4, qualifications = $5, teaching_experience = $6,
              languages = $7, hourly_rate_minor = $8, timezone = $9, updated_at = now()
        WHERE account_id = $1`,
      [
        actor.accountId,
        input.displayName,
        input.headline,
        input.bio,
        input.qualifications,
        input.teachingExperience,
        input.languages,
        input.hourlyRateMinor,
        input.timezone,
      ],
    );
    // Skills that are removed disappear; newly claimed skills start unverified and are never shown
    // or matched as verified until a verifier confirms them (TAL-02).
    await exec(
      "DELETE FROM talent_skills WHERE talent_id = $1 AND subject_id NOT IN (SELECT id FROM subjects WHERE slug = ANY($2::text[]))",
      [actor.accountId, input.skills],
    );
    await exec(
      `INSERT INTO talent_skills (talent_id, subject_id, verified)
       SELECT $1, id, false FROM subjects WHERE slug = ANY($2::text[]) AND enabled
       ON CONFLICT (talent_id, subject_id) DO NOTHING`,
      [actor.accountId, input.skills],
    );
    if (current.verification_status === "approved" && current.qualifications !== input.qualifications) {
      await audit({ actor, action: "talent.credentials_edited", objectType: "talent", objectId: actor.accountId, reason: "Qualifications text changed after approval" });
    }
  });
}

export async function setAvailability(actor: Actor, slots: Array<{ weekday: number; startMinute: number; endMinute: number }>): Promise<void> {
  requireMember(actor);
  requireActive(actor);
  await tx(async () => {
    const exists = await maybeOne("SELECT 1 FROM talent_profiles WHERE account_id = $1", [actor.accountId]);
    if (!exists) throw conflict("Start a talent application first.");
    await exec("DELETE FROM talent_availability WHERE talent_id = $1", [actor.accountId]);
    for (const slot of slots) {
      await exec("INSERT INTO talent_availability (talent_id, weekday, start_minute, end_minute) VALUES ($1, $2, $3, $4)", [
        actor.accountId,
        slot.weekday,
        slot.startMinute,
        slot.endMinute,
      ]);
    }
  });
}

export async function addPortfolioItem(
  actor: Actor,
  input: { kind: string; title: string; organisation?: string; description?: string; startYear?: number; endYear?: number },
): Promise<{ id: string }> {
  requireMember(actor);
  requireActive(actor);
  const exists = await maybeOne("SELECT 1 FROM talent_profiles WHERE account_id = $1", [actor.accountId]);
  if (!exists) throw conflict("Start a talent application first.");
  const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM talent_portfolio_items WHERE talent_id = $1", [actor.accountId]);
  if (count.n >= 30) throw conflict("You can list up to 30 qualifications and experience items.");
  return one<{ id: string }>(
    `INSERT INTO talent_portfolio_items (talent_id, kind, title, organisation, description, start_year, end_year)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [actor.accountId, input.kind, input.title, input.organisation ?? null, input.description ?? null, input.startYear ?? null, input.endYear ?? null],
  );
}

export async function removePortfolioItem(actor: Actor, itemId: string): Promise<void> {
  requireMember(actor);
  const changed = await exec("DELETE FROM talent_portfolio_items WHERE id = $1 AND talent_id = $2", [itemId, actor.accountId]);
  if (changed === 0) throw notFound();
}

/**
 * Submits the application for human verification with supporting evidence.
 * Evidence is held privately and is never shown to buyers.
 */
export async function submitTalentApplication(
  actor: Actor,
  input: { statement: string; evidence: Array<{ kind: string; description: string; referenceUrl?: string; fileId?: string }> },
): Promise<{ caseId: string }> {
  requireMember(actor);
  requireVerified(actor);
  requireExpertAccount(actor);
  return tx(async () => {
    const profile = await maybeOne<{ verification_status: string; headline: string; bio: string; qualifications: string; hourly_rate_minor: number | null }>(
      "SELECT verification_status, headline, bio, qualifications, hourly_rate_minor FROM talent_profiles WHERE account_id = $1 FOR UPDATE",
      [actor.accountId],
    );
    if (!profile) throw conflict("Start a talent application first.");
    if (!["draft", "clarification", "rejected"].includes(profile.verification_status)) {
      throw conflict(
        profile.verification_status === "pending"
          ? "Your application is already with our verification team."
          : "Your profile has already been verified.",
      );
    }
    const skills = await one<{ n: number }>("SELECT count(*)::int AS n FROM talent_skills WHERE talent_id = $1", [actor.accountId]);
    if (!profile.headline || profile.bio.length < 80 || !profile.qualifications || !profile.hourly_rate_minor || skills.n === 0) {
      throw invalid("Complete your profile, skills and rate before submitting for verification.");
    }
    if (input.evidence.length === 0) {
      throw invalid("Add at least one piece of evidence (for example a qualification or a professional profile we can check).");
    }
    for (const item of input.evidence) {
      // Staff open these links from the console, so only ordinary web addresses are stored:
      // never javascript:, data: or any other scheme a browser might execute.
      if (item.referenceUrl && !/^https?:\/\/[^\s<>"']+\.[^\s<>"']+$/i.test(item.referenceUrl)) {
        throw invalid("Evidence links must be full web addresses starting with https://", { referenceUrl: "Enter a full web address starting with https://" });
      }
      if (item.fileId) {
        const file = await maybeOne<{ scan_state: string }>(
          "SELECT scan_state FROM files WHERE id = $1 AND owner_id = $2 AND purpose = 'verification_evidence' AND deleted_at IS NULL",
          [item.fileId, actor.accountId],
        );
        if (!file) throw invalid("One of the evidence files could not be found.");
        if (file.scan_state !== "clean") throw invalid("One of the evidence files did not pass our safety checks.");
      }
    }
    const existing = await maybeOne<{ id: string }>(
      "SELECT id FROM verification_cases WHERE account_id = $1 AND status = 'clarification' FOR UPDATE",
      [actor.accountId],
    );
    let caseId: string;
    if (existing) {
      caseId = existing.id;
      await exec(
        "UPDATE verification_cases SET status = 'pending', statement = $2, submitted_at = now(), decided_by = NULL, decided_at = NULL WHERE id = $1",
        [caseId, input.statement],
      );
    } else {
      const created = await one<{ id: string }>(
        `INSERT INTO verification_cases (subject_kind, account_id, status, statement, submitted_by, policy_version)
         VALUES ('talent', $1, 'pending', $2, $1, $3) RETURNING id`,
        [actor.accountId, input.statement, CURRENT_POLICY_VERSIONS.academic_integrity],
      );
      caseId = created.id;
    }
    for (const item of input.evidence) {
      await exec(
        "INSERT INTO verification_evidence (case_id, file_id, kind, description, reference_url) VALUES ($1, $2, $3, $4, $5)",
        [caseId, item.fileId ?? null, item.kind, item.description, item.referenceUrl ?? null],
      );
    }
    await exec("UPDATE talent_profiles SET verification_status = 'pending', updated_at = now() WHERE account_id = $1", [actor.accountId]);
    await exec(
      "INSERT INTO account_roles (account_id, role, status) VALUES ($1, 'talent', 'pending') ON CONFLICT (account_id, role) DO NOTHING",
      [actor.accountId],
    );
    await recordTransition({ objectType: "talent", objectId: actor.accountId, from: profile.verification_status, to: "pending", actor });
    await audit({ actor, action: "talent.application_submitted", objectType: "verification_case", objectId: caseId });
    await emit("talent.application_submitted", { type: "talent", id: actor.accountId }, { account_id: actor.accountId, case_id: caseId }, {
      dedupeKey: `talent.application_submitted:${caseId}:${Date.now()}`,
    });
    return { caseId };
  });
}

/* ───────────── Discovery and ranking ───────────── */

export interface TalentCard {
  account_id: string;
  display_name: string;
  headline: string;
  hourly_rate_minor: number;
  currency: string;
  timezone: string;
  languages: string[];
  avatar_hue: number;
  verified_at: string | null;
  skills: string[];
  rating_avg: number | null;
  rating_count: number;
  completed_bookings: number;
  has_availability: boolean;
  is_new: boolean;
  score: number;
}

export interface TalentSearch {
  subjectSlug?: string;
  categorySlug?: string;
  query?: string;
  maxRateMinor?: number;
  language?: string;
  weekday?: number;
  sort?: "recommended" | "rate_low" | "rating" | "newest";
}

/**
 * Ranking is intentionally simple and explainable (PRD-001 §07 "Discovery rules"):
 *   expertise      — verified skill in the requested subject
 *   satisfaction   — Bayesian-smoothed review average (prior 4.5 × 3 reviews)
 *   reliability    — share of confirmed bookings that completed without an upheld dispute
 *   availability   — has published availability, and on the requested weekday
 *   conduct        — penalty for upheld moderation cases in the last 180 days
 *   fair exposure  — a modest boost while a specialist has fewer than 3 completed bookings
 * There are no sponsored placements and nothing here rewards volume or grades.
 */
export function rankScore(input: {
  subjectMatch: boolean;
  ratingSum: number;
  ratingCount: number;
  completed: number;
  troubled: number;
  hasAvailability: boolean;
  weekdayMatch: boolean;
  conductCases: number;
}): number {
  const smoothedRating = (input.ratingSum + 4.5 * 3) / (input.ratingCount + 3);
  const reliability = (input.completed + 4) / (input.completed + input.troubled + 4);
  let score = 0;
  score += input.subjectMatch ? 30 : 0;
  score += ((smoothedRating - 3) / 2) * 30;
  score += reliability * 20;
  score += input.hasAvailability ? 6 : 0;
  score += input.weekdayMatch ? 6 : 0;
  score += input.completed < 3 ? 8 : 0;
  score -= Math.min(input.conductCases, 3) * 10;
  return Math.round(score * 100) / 100;
}

interface CandidateRow {
  account_id: string;
  display_name: string;
  headline: string;
  hourly_rate_minor: number;
  currency: string;
  timezone: string;
  languages: string[];
  avatar_hue: number;
  verified_at: string | null;
  skills: string[] | null;
  rating_sum: number;
  rating_count: number;
  completed: number;
  troubled: number;
  slots: number;
  weekday_slots: number;
  conduct_cases: number;
  subject_match: boolean;
}

export async function searchTalent(search: TalentSearch, page?: Partial<Page>): Promise<{ items: TalentCard[]; total: number }> {
  const { limit, offset } = clampPage(page);
  const params: unknown[] = [];
  const where: string[] = ["t.verification_status = 'approved'", "a.status = 'active'", "t.hourly_rate_minor IS NOT NULL"];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };

  let subjectMatchSql = "false";
  if (search.subjectSlug) {
    const p = add(search.subjectSlug);
    subjectMatchSql = `EXISTS (SELECT 1 FROM talent_skills k JOIN subjects s ON s.id = k.subject_id WHERE k.talent_id = t.account_id AND k.verified AND s.slug = ${p})`;
    where.push(subjectMatchSql);
  }
  if (search.categorySlug) {
    const p = add(search.categorySlug);
    where.push(
      `EXISTS (SELECT 1 FROM talent_skills k JOIN subjects s ON s.id = k.subject_id JOIN subject_categories c ON c.id = s.category_id
               WHERE k.talent_id = t.account_id AND k.verified AND c.slug = ${p})`,
    );
  }
  if (search.query) {
    const p = add(`%${search.query.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(
      `(t.display_name ILIKE ${p} OR t.headline ILIKE ${p} OR t.bio ILIKE ${p}
        OR EXISTS (SELECT 1 FROM talent_skills k JOIN subjects s ON s.id = k.subject_id WHERE k.talent_id = t.account_id AND k.verified AND s.name ILIKE ${p}))`,
    );
  }
  if (search.maxRateMinor) where.push(`t.hourly_rate_minor <= ${add(search.maxRateMinor)}`);
  if (search.language) where.push(`${add(search.language)} = ANY(t.languages)`);
  const weekdayParam = add(search.weekday ?? -1);
  if (search.weekday !== undefined) {
    where.push(`EXISTS (SELECT 1 FROM talent_availability v WHERE v.talent_id = t.account_id AND v.weekday = ${weekdayParam})`);
  }

  // Pilot-scale: rank up to 300 matching specialists in the application, then page.
  const rows = await q<CandidateRow>(
    `SELECT t.account_id, t.display_name, t.headline, t.hourly_rate_minor, t.currency, t.timezone, t.languages, a.avatar_hue, t.verified_at,
            (SELECT array_agg(s.name ORDER BY s.name) FROM talent_skills k JOIN subjects s ON s.id = k.subject_id
              WHERE k.talent_id = t.account_id AND k.verified) AS skills,
            (SELECT coalesce(sum(r.rating), 0)::int FROM reviews r WHERE r.subject_id = t.account_id AND r.direction = 'buyer_to_talent' AND r.status = 'published') AS rating_sum,
            (SELECT count(*)::int FROM reviews r WHERE r.subject_id = t.account_id AND r.direction = 'buyer_to_talent' AND r.status = 'published') AS rating_count,
            (SELECT count(*)::int FROM bookings b WHERE b.talent_id = t.account_id AND b.state = 'completed') AS completed,
            (SELECT count(*)::int FROM financial_cases c JOIN bookings b ON b.id = c.booking_id
              WHERE b.talent_id = t.account_id AND c.kind = 'dispute' AND c.outcome IN ('full_refund', 'partial_refund')) AS troubled,
            (SELECT count(*)::int FROM talent_availability v WHERE v.talent_id = t.account_id) AS slots,
            (SELECT count(*)::int FROM talent_availability v WHERE v.talent_id = t.account_id AND v.weekday = ${weekdayParam}) AS weekday_slots,
            (SELECT count(*)::int FROM moderation_cases m WHERE m.subject_account_id = t.account_id AND m.action IN ('hide', 'remove', 'warn')
               AND m.decided_at > now() - interval '180 days') AS conduct_cases,
            ${subjectMatchSql} AS subject_match
       FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
      WHERE ${where.join(" AND ")}
      LIMIT 300`,
    params,
  );

  const cards: Array<TalentCard & { verifiedAtMs: number }> = rows.map((row) => ({
    account_id: row.account_id,
    display_name: row.display_name,
    headline: row.headline,
    hourly_rate_minor: row.hourly_rate_minor,
    currency: row.currency,
    timezone: row.timezone,
    languages: row.languages,
    avatar_hue: row.avatar_hue,
    verified_at: row.verified_at,
    skills: row.skills ?? [],
    rating_avg: row.rating_count > 0 ? Math.round((row.rating_sum / row.rating_count) * 10) / 10 : null,
    rating_count: row.rating_count,
    completed_bookings: row.completed,
    has_availability: row.slots > 0,
    is_new: row.completed < 3,
    score: rankScore({
      subjectMatch: row.subject_match,
      ratingSum: row.rating_sum,
      ratingCount: row.rating_count,
      completed: row.completed,
      troubled: row.troubled,
      hasAvailability: row.slots > 0,
      weekdayMatch: row.weekday_slots > 0,
      conductCases: row.conduct_cases,
    }),
    verifiedAtMs: row.verified_at ? Date.parse(row.verified_at) : 0,
  }));

  const sort = search.sort ?? "recommended";
  cards.sort((a, b) => {
    if (sort === "rate_low") return a.hourly_rate_minor - b.hourly_rate_minor || b.score - a.score;
    if (sort === "rating") return (b.rating_avg ?? 0) - (a.rating_avg ?? 0) || b.rating_count - a.rating_count;
    if (sort === "newest") return b.verifiedAtMs - a.verifiedAtMs;
    return b.score - a.score || a.display_name.localeCompare(b.display_name);
  });

  return {
    total: cards.length,
    items: cards.slice(offset, offset + limit).map(({ verifiedAtMs: _ignored, ...card }) => card),
  };
}

export interface PublicTalentProfile extends TalentCard {
  bio: string;
  qualifications: string;
  teaching_experience: string;
  portfolio: PortfolioItemView[];
  availability: AvailabilitySlot[];
  reviews: Array<{ id: string; rating: number; body: string | null; created_at: string; author: string }>;
  listings: ListingView[];
}

/** REV-02: only approved fields, verified skills and genuine reviews are shown. Suspended profiles are not found. */
export async function getPublicTalent(talentId: string): Promise<PublicTalentProfile> {
  const base = await maybeOne<{ bio: string; qualifications: string; teaching_experience: string; display_name: string }>(
    `SELECT t.bio, t.qualifications, t.teaching_experience, t.display_name
       FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
      WHERE t.account_id = $1 AND t.verification_status = 'approved' AND a.status = 'active'`,
    [talentId],
  );
  if (!base) throw notFound("That specialist is not available.");
  const { items } = await searchTalentById(talentId);
  const card = items[0];
  if (!card) throw notFound("That specialist is not available.");
  const [portfolio, availability, reviews, listings] = await Promise.all([
    q<PortfolioItemView>(
      "SELECT id, kind, title, organisation, description, start_year, end_year, verified FROM talent_portfolio_items WHERE talent_id = $1 ORDER BY kind, end_year DESC NULLS FIRST, created_at",
      [talentId],
    ),
    q<AvailabilitySlot>("SELECT weekday, start_minute, end_minute FROM talent_availability WHERE talent_id = $1 ORDER BY weekday, start_minute", [talentId]),
    q<{ id: string; rating: number; body: string | null; created_at: string; author: string }>(
      `SELECT r.id, r.rating, r.body, r.created_at,
              CASE WHEN b.org_id IS NOT NULL THEN 'Partner organisation' ELSE split_part(a.display_name, ' ', 1) END AS author
         FROM reviews r JOIN bookings b ON b.id = r.booking_id JOIN accounts a ON a.id = r.author_id
        WHERE r.subject_id = $1 AND r.direction = 'buyer_to_talent' AND r.status = 'published'
        ORDER BY r.created_at DESC LIMIT 20`,
      [talentId],
    ),
    listListings({ talentId, publicOnly: true }),
  ]);
  return { ...card, ...base, portfolio, availability, reviews, listings };
}

async function searchTalentById(talentId: string): Promise<{ items: TalentCard[] }> {
  const all = await searchTalent({}, { limit: 100, offset: 0 });
  const found = all.items.find((c) => c.account_id === talentId);
  if (found) return { items: [found] };
  // Outside the first page of the unfiltered ranking: load it directly.
  const row = await maybeOne<CandidateRow>(
    `SELECT t.account_id, t.display_name, t.headline, coalesce(t.hourly_rate_minor, 0) AS hourly_rate_minor, t.currency, t.timezone, t.languages,
            a.avatar_hue, t.verified_at,
            (SELECT array_agg(s.name ORDER BY s.name) FROM talent_skills k JOIN subjects s ON s.id = k.subject_id WHERE k.talent_id = t.account_id AND k.verified) AS skills,
            (SELECT coalesce(sum(r.rating), 0)::int FROM reviews r WHERE r.subject_id = t.account_id AND r.direction = 'buyer_to_talent' AND r.status = 'published') AS rating_sum,
            (SELECT count(*)::int FROM reviews r WHERE r.subject_id = t.account_id AND r.direction = 'buyer_to_talent' AND r.status = 'published') AS rating_count,
            (SELECT count(*)::int FROM bookings b WHERE b.talent_id = t.account_id AND b.state = 'completed') AS completed,
            0 AS troubled, (SELECT count(*)::int FROM talent_availability v WHERE v.talent_id = t.account_id) AS slots,
            0 AS weekday_slots, 0 AS conduct_cases, false AS subject_match
       FROM talent_profiles t JOIN accounts a ON a.id = t.account_id
      WHERE t.account_id = $1 AND t.verification_status = 'approved' AND a.status = 'active'`,
    [talentId],
  );
  if (!row) return { items: [] };
  return {
    items: [
      {
        account_id: row.account_id,
        display_name: row.display_name,
        headline: row.headline,
        hourly_rate_minor: row.hourly_rate_minor,
        currency: row.currency,
        timezone: row.timezone,
        languages: row.languages,
        avatar_hue: row.avatar_hue,
        verified_at: row.verified_at,
        skills: row.skills ?? [],
        rating_avg: row.rating_count > 0 ? Math.round((row.rating_sum / row.rating_count) * 10) / 10 : null,
        rating_count: row.rating_count,
        completed_bookings: row.completed,
        has_availability: row.slots > 0,
        is_new: row.completed < 3,
        score: 0,
      },
    ],
  };
}

/* ───────────── Saved specialists ───────────── */

export async function saveTalent(actor: Actor, talentId: string): Promise<void> {
  requireMember(actor);
  const ok = await maybeOne("SELECT 1 FROM talent_profiles WHERE account_id = $1 AND verification_status = 'approved'", [talentId]);
  if (!ok) throw notFound();
  await exec("INSERT INTO saved_talent (account_id, talent_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [actor.accountId, talentId]);
}

export async function unsaveTalent(actor: Actor, talentId: string): Promise<void> {
  await exec("DELETE FROM saved_talent WHERE account_id = $1 AND talent_id = $2", [actor.accountId, talentId]);
}

export async function listSavedTalentIds(actor: Actor): Promise<string[]> {
  const rows = await q<{ talent_id: string }>("SELECT talent_id FROM saved_talent WHERE account_id = $1 ORDER BY created_at DESC", [actor.accountId]);
  return rows.map((r) => r.talent_id);
}

export async function listTalentCardsByIds(ids: readonly string[]): Promise<TalentCard[]> {
  if (ids.length === 0) return [];
  const all = await searchTalent({}, { limit: 100, offset: 0 });
  const byId = new Map(all.items.map((c) => [c.account_id, c]));
  const cards: TalentCard[] = [];
  for (const id of ids) {
    const card = byId.get(id) ?? (await searchTalentById(id)).items[0];
    if (card) cards.push(card);
  }
  return cards;
}

/* ───────────── Service catalogue ───────────── */

export interface ListingView {
  id: string;
  talent_id: string;
  talent_name: string;
  subject: string;
  subject_slug: string;
  category: string;
  title: string;
  description: string;
  outcomes: string;
  format: string;
  session_minutes: number;
  price_minor: number;
  currency: string;
  cancellation_terms: string | null;
  state: string;
  moderation_reason: string | null;
  updated_at: string;
}

const LISTING_SELECT = `SELECT l.id, l.talent_id, t.display_name AS talent_name, s.name AS subject, s.slug AS subject_slug, c.name AS category,
    l.title, l.description, l.outcomes, l.format, l.session_minutes, l.price_minor, l.currency, l.cancellation_terms, l.state,
    l.moderation_reason, l.updated_at
  FROM service_listings l
  JOIN talent_profiles t ON t.account_id = l.talent_id
  JOIN accounts a ON a.id = t.account_id
  JOIN subjects s ON s.id = l.subject_id
  JOIN subject_categories c ON c.id = s.category_id`;

export async function listListings(filter: {
  talentId?: string;
  publicOnly?: boolean;
  subjectSlug?: string;
  categorySlug?: string;
  query?: string;
  state?: string;
  page?: Partial<Page>;
}): Promise<ListingView[]> {
  const { limit, offset } = clampPage(filter.page ?? { limit: 60 });
  const params: unknown[] = [];
  const where: string[] = [];
  const add = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  if (filter.publicOnly) where.push("l.state = 'published' AND t.verification_status = 'approved' AND a.status = 'active'");
  if (filter.talentId) where.push(`l.talent_id = ${add(filter.talentId)}`);
  if (filter.subjectSlug) where.push(`s.slug = ${add(filter.subjectSlug)}`);
  if (filter.categorySlug) where.push(`c.slug = ${add(filter.categorySlug)}`);
  if (filter.state) where.push(`l.state = ${add(filter.state)}`);
  if (filter.query) {
    const p = add(`%${filter.query.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(l.title ILIKE ${p} OR l.description ILIKE ${p} OR s.name ILIKE ${p})`);
  }
  return q<ListingView>(
    `${LISTING_SELECT} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY l.updated_at DESC LIMIT ${add(limit)} OFFSET ${add(offset)}`,
    params,
  );
}

export async function getPublicListing(listingId: string): Promise<ListingView> {
  const row = await maybeOne<ListingView>(
    `${LISTING_SELECT} WHERE l.id = $1 AND l.state = 'published' AND t.verification_status = 'approved' AND a.status = 'active'`,
    [listingId],
  );
  if (!row) throw notFound();
  return row;
}

/** CAT-01: a listing cannot promise grades or offer completed work, and every revision is reviewed before it is public. */
export async function saveListing(actor: Actor, input: ServiceListingInput, listingId?: string): Promise<{ id: string }> {
  requireApprovedTalent(actor);
  const screening = screenText("listing", input.title, input.description, input.outcomes);
  if (screening.verdict === "likely_prohibited") {
    throw new AppError("POLICY_REVIEW", "This listing describes a service AfterClass does not allow. Please revise it.", { details: screening });
  }
  const subject = await maybeOne<{ id: string }>(
    `SELECT s.id FROM subjects s JOIN talent_skills k ON k.subject_id = s.id
      WHERE s.slug = $1 AND k.talent_id = $2 AND k.verified AND s.enabled`,
    [input.subjectSlug, actor.accountId],
  );
  if (!subject) throw invalid("You can only list services in subjects that are verified on your profile.", { subjectSlug: "Not a verified skill" });

  return tx(async () => {
    if (listingId) {
      const current = await maybeOne<{ state: string }>("SELECT state FROM service_listings WHERE id = $1 AND talent_id = $2 FOR UPDATE", [
        listingId,
        actor.accountId,
      ]);
      if (!current) throw notFound();
      if (current.state === "archived") throw conflict("Archived listings cannot be edited.");
      await exec(
        `UPDATE service_listings SET subject_id = $3, title = $4, description = $5, outcomes = $6, format = $7, session_minutes = $8,
                price_minor = $9, cancellation_terms = $10, state = 'in_review', screening = $11, moderation_reason = NULL,
                version = version + 1, updated_at = now()
          WHERE id = $1 AND talent_id = $2`,
        [
          listingId,
          actor.accountId,
          subject.id,
          input.title,
          input.description,
          input.outcomes,
          input.format,
          input.sessionMinutes,
          input.priceMinor,
          input.cancellationTerms ?? null,
          JSON.stringify(screening),
        ],
      );
      await recordTransition({ objectType: "listing", objectId: listingId, from: current.state, to: "in_review", actor });
      return { id: listingId };
    }
    const count = await one<{ n: number }>("SELECT count(*)::int AS n FROM service_listings WHERE talent_id = $1 AND state <> 'archived'", [actor.accountId]);
    if (count.n >= 12) throw conflict("You can have up to 12 active listings.");
    const created = await one<{ id: string }>(
      `INSERT INTO service_listings (talent_id, subject_id, title, description, outcomes, format, session_minutes, price_minor,
                                     cancellation_terms, state, screening)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'in_review', $10) RETURNING id`,
      [
        actor.accountId,
        subject.id,
        input.title,
        input.description,
        input.outcomes,
        input.format,
        input.sessionMinutes,
        input.priceMinor,
        input.cancellationTerms ?? null,
        JSON.stringify(screening),
      ],
    );
    await recordTransition({ objectType: "listing", objectId: created.id, from: null, to: "in_review", actor });
    return created;
  });
}

export async function archiveListing(actor: Actor, listingId: string): Promise<void> {
  requireMember(actor);
  const changed = await exec(
    "UPDATE service_listings SET state = 'archived', updated_at = now() WHERE id = $1 AND talent_id = $2 AND state <> 'archived'",
    [listingId, actor.accountId],
  );
  if (changed === 0) throw notFound();
}

/* ───────────── Workspace summaries ───────────── */

export interface TalentOverview {
  opportunities: number;
  proposalsOpen: number;
  proposalsAwaitingReview: number;
  activeBookings: number;
  awaitingConfirmation: number;
  earnedMinor: number;
  pendingMinor: number;
  ratingAvg: number | null;
  ratingCount: number;
}

export async function getTalentOverview(actor: Actor): Promise<TalentOverview> {
  requireMember(actor);
  const row = await one<{
    opportunities: number;
    proposals_open: number;
    proposals_review: number;
    active: number;
    awaiting: number;
    earned: number;
    pending: number;
    rating_sum: number;
    rating_count: number;
  }>(
    `SELECT
       (SELECT count(*)::int FROM requests r
         WHERE r.state = 'open' AND r.buyer_id <> $1 AND (r.expires_at IS NULL OR r.expires_at > now())
           AND (r.direct_talent_id IS NULL OR r.direct_talent_id = $1)
           AND NOT EXISTS (SELECT 1 FROM proposals p WHERE p.request_id = r.id AND p.talent_id = $1 AND p.request_revision = r.revision))
       -- D-044: every open request and every open client post counts, whatever the subject.
       + (SELECT count(*)::int FROM project_posts pp WHERE pp.status = 'open' AND pp.author_id <> $1
           AND NOT EXISTS (SELECT 1 FROM conversations c WHERE c.project_post_id = pp.id AND c.started_by = $1)) AS opportunities,
       (SELECT count(*)::int FROM proposals WHERE talent_id = $1 AND state = 'submitted' AND moderation_state = 'approved' AND expires_at > now()) AS proposals_open,
       (SELECT count(*)::int FROM proposals WHERE talent_id = $1 AND state = 'submitted' AND moderation_state = 'pending') AS proposals_review,
       (SELECT count(*)::int FROM bookings WHERE talent_id = $1 AND state IN ('confirmed','scheduled','in_progress')) AS active,
       (SELECT count(*)::int FROM bookings WHERE talent_id = $1 AND state = 'completion_pending') AS awaiting,
       (SELECT coalesce(sum(amount_minor), 0)::bigint FROM transfers WHERE talent_id = $1 AND state = 'paid') AS earned,
       (SELECT coalesce(sum(amount_minor), 0)::bigint FROM transfers WHERE talent_id = $1 AND state IN ('not_eligible','eligible','held','pending','failed')) AS pending,
       (SELECT coalesce(sum(rating), 0)::int FROM reviews WHERE subject_id = $1 AND direction = 'buyer_to_talent' AND status = 'published') AS rating_sum,
       (SELECT count(*)::int FROM reviews WHERE subject_id = $1 AND direction = 'buyer_to_talent' AND status = 'published') AS rating_count`,
    [actor.accountId],
  );
  const approved = actor.talentStatus === "approved";
  return {
    opportunities: approved ? row.opportunities : 0,
    proposalsOpen: row.proposals_open,
    proposalsAwaitingReview: row.proposals_review,
    activeBookings: row.active,
    awaitingConfirmation: row.awaiting,
    earnedMinor: row.earned,
    pendingMinor: row.pending,
    ratingAvg: row.rating_count > 0 ? Math.round((row.rating_sum / row.rating_count) * 10) / 10 : null,
    ratingCount: row.rating_count,
  };
}

export interface TalentPerformance {
  proposalsSent: number;
  proposalsSelected: number;
  winRate: number | null;
  bookingsCompleted: number;
  bookingsCancelled: number;
  disputesUpheld: number;
  completionRate: number | null;
  ratingAvg: number | null;
  ratingCount: number;
  ratingBreakdown: Array<{ rating: number; count: number }>;
  earningsByMonth: Array<{ month: string; net_minor: number; bookings: number }>;
}

/** Performance is about reliability and satisfaction. It never measures learners' grades or volume of work. */
export async function getTalentPerformance(actor: Actor): Promise<TalentPerformance> {
  requireMember(actor);
  const totals = await one<{ sent: number; selected: number; completed: number; cancelled: number; upheld: number; rating_sum: number; rating_count: number }>(
    `SELECT
       (SELECT count(*)::int FROM proposals WHERE talent_id = $1 AND state <> 'draft') AS sent,
       (SELECT count(*)::int FROM bookings b WHERE b.talent_id = $1
          AND EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL)) AS selected,
       (SELECT count(*)::int FROM bookings WHERE talent_id = $1 AND state = 'completed') AS completed,
       (SELECT count(*)::int FROM bookings b WHERE b.talent_id = $1 AND b.state = 'cancelled'
          AND EXISTS (SELECT 1 FROM payment_attempts p WHERE p.booking_id = b.id AND p.captured_at IS NOT NULL)) AS cancelled,
       (SELECT count(*)::int FROM financial_cases c JOIN bookings b ON b.id = c.booking_id
         WHERE b.talent_id = $1 AND c.kind = 'dispute' AND c.outcome IN ('full_refund','partial_refund')) AS upheld,
       (SELECT coalesce(sum(rating), 0)::int FROM reviews WHERE subject_id = $1 AND direction = 'buyer_to_talent' AND status = 'published') AS rating_sum,
       (SELECT count(*)::int FROM reviews WHERE subject_id = $1 AND direction = 'buyer_to_talent' AND status = 'published') AS rating_count`,
    [actor.accountId],
  );
  const breakdown = await q<{ rating: number; count: number }>(
    `SELECT g.rating, count(r.id)::int AS count
       FROM generate_series(5, 1, -1) AS g(rating)
       LEFT JOIN reviews r ON r.rating = g.rating AND r.subject_id = $1 AND r.direction = 'buyer_to_talent' AND r.status = 'published'
      GROUP BY g.rating ORDER BY g.rating DESC`,
    [actor.accountId],
  );
  const earningsByMonth = await q<{ month: string; net_minor: number; bookings: number }>(
    `SELECT to_char(date_trunc('month', paid_at), 'YYYY-MM') AS month, sum(amount_minor)::bigint AS net_minor, count(*)::int AS bookings
       FROM transfers WHERE talent_id = $1 AND state = 'paid' AND paid_at IS NOT NULL
      GROUP BY 1 ORDER BY 1 DESC LIMIT 12`,
    [actor.accountId],
  );
  const finished = totals.completed + totals.cancelled;
  return {
    proposalsSent: totals.sent,
    proposalsSelected: totals.selected,
    winRate: totals.sent > 0 ? Math.round((totals.selected / totals.sent) * 100) : null,
    bookingsCompleted: totals.completed,
    bookingsCancelled: totals.cancelled,
    disputesUpheld: totals.upheld,
    completionRate: finished > 0 ? Math.round((totals.completed / finished) * 100) : null,
    ratingAvg: totals.rating_count > 0 ? Math.round((totals.rating_sum / totals.rating_count) * 10) / 10 : null,
    ratingCount: totals.rating_count,
    ratingBreakdown: breakdown,
    earningsByMonth,
  };
}
