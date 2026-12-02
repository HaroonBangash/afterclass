"use server";

/**
 * Server actions for the talent workspace. Each one resolves the member from
 * the session and calls a domain service with that actor; the service decides
 * what is allowed. Nothing here can mark anyone as verified.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  availabilitySchema,
  idSchema,
  invalid,
  portfolioItemSchema,
  proposalSchema,
  serviceListingSchema,
  talentApplicationSubmitSchema,
  talentProfileSchema,
} from "@afterclass/core";
import { payments, requests, talent } from "@afterclass/server";
import { z } from "zod";
import { checked, int, optional, pounds, run, str, type ActionState } from "@/lib/actions";
import { requireMember } from "@/lib/session";

const refreshApp = () => revalidatePath("/app", "layout");
const id = (formData: FormData, key: string): string => idSchema.parse(str(formData, key));

/** Checkbox groups are posted as `prefix:value = on`, so each box keeps its own state after a failed submit. */
const ticked = (formData: FormData, prefix: string): string[] =>
  [...new Set([...formData.keys()].filter((key) => key.startsWith(prefix) && formData.get(key) === "on").map((key) => key.slice(prefix.length)))];

/** An amount typed in pounds, as pence. Unparseable input is reported against the field the person typed in. */
function amount(formData: FormData, key: string, label: string): number {
  const value = pounds(formData, key);
  if (Number.isNaN(value)) throw invalid(`Enter the ${label} in pounds, for example 45 or 45.50.`, { [key]: "Enter an amount in pounds, for example 45 or 45.50" });
  return value;
}

/** Schema field names differ from a few form field names; point each message at the control the person used. */
async function mapped(formData: FormData, names: Record<string, string>, body: () => Promise<ActionState | void>): Promise<ActionState> {
  const state = await run(formData, body);
  if (!state.fields) return state;
  const fields: Record<string, string> = {};
  for (const [key, message] of Object.entries(state.fields)) fields[names[key] ?? names[key.split(".")[0] ?? ""] ?? key] = message;
  return { ...state, fields };
}

function clockToMinutes(value: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes >= 0 && minutes <= 1440 ? minutes : null;
}

/* ── Application and profile ──────────────────────────────────────────── */

export async function startTalentApplicationAction(): Promise<void> {
  const actor = await requireMember();
  await talent.startTalentApplication(actor);
  refreshApp();
  redirect("/app/talent/profile?started=1");
}

export async function saveTalentProfileAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return mapped(formData, { hourlyRateMinor: "hourlyRate" }, async () => {
    const actor = await requireMember();
    const input = talentProfileSchema.parse({
      displayName: str(formData, "displayName"),
      headline: str(formData, "headline"),
      bio: str(formData, "bio"),
      qualifications: str(formData, "qualifications"),
      teachingExperience: str(formData, "teachingExperience"),
      languages: ticked(formData, "lang:"),
      hourlyRateMinor: amount(formData, "hourlyRate", "hourly rate"),
      timezone: str(formData, "timezone"),
      skills: ticked(formData, "skill:"),
    });
    await talent.saveTalentProfile(actor, input);
    refreshApp();
    return { ok: true, message: "Profile saved." };
  });
}

export async function setAvailabilityAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const rows = Math.min(int(formData, "rows") || 0, 42);
    const slots: Array<{ weekday: number; startMinute: number; endMinute: number }> = [];
    for (let index = 0; index < rows; index += 1) {
      const start = str(formData, `start_${index}`);
      const end = str(formData, `end_${index}`);
      if (!start && !end) continue;
      const startMinute = clockToMinutes(start);
      const endMinute = clockToMinutes(end);
      if (startMinute === null || endMinute === null) throw invalid("Give both a start and an end time for each row you fill in.");
      if (endMinute <= startMinute) throw invalid("Each end time needs to be later than its start time.");
      slots.push({ weekday: int(formData, `weekday_${index}`), startMinute, endMinute });
    }
    await talent.setAvailability(actor, availabilitySchema.parse({ slots }).slots);
    refreshApp();
    return { ok: true, message: slots.length ? "Availability saved." : "Availability cleared." };
  });
}

export async function addPortfolioItemAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const year = (key: string) => (str(formData, key) ? int(formData, key) : undefined);
    const input = portfolioItemSchema.parse({
      kind: str(formData, "kind"),
      title: str(formData, "title"),
      organisation: optional(formData, "organisation"),
      description: optional(formData, "description"),
      startYear: year("startYear"),
      endYear: year("endYear"),
    });
    await talent.addPortfolioItem(actor, input);
    refreshApp();
    return { ok: true, message: "Added." };
  });
}

export async function removePortfolioItemAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await talent.removePortfolioItem(actor, id(formData, "itemId"));
  refreshApp();
}

const evidenceSchema = z
  .array(
    z.object({
      kind: z.enum(["identity", "qualification", "teaching", "other"]),
      description: z.string().trim().min(5, "Describe this evidence in a few words").max(500),
      referenceUrl: z.string().trim().url("Enter a full web address starting with https://").max(300).optional(),
      fileId: idSchema.optional(),
    }),
  )
  .min(1, "Add at least one piece of evidence")
  .max(5);

export async function submitTalentApplicationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return mapped(formData, { evidence: "evidence" }, async () => {
    const actor = await requireMember();
    const base = talentApplicationSubmitSchema.parse({
      statement: str(formData, "statement"),
      integrityAgreement: checked(formData, "integrityAgreement"),
      rightToWorkConfirmed: checked(formData, "rightToWorkConfirmed"),
    });
    const rows = [];
    for (let index = 0; index < 5; index += 1) {
      const description = str(formData, `evidence_description_${index}`);
      const referenceUrl = optional(formData, `evidence_url_${index}`);
      const fileId = optional(formData, `evidence_file_${index}`);
      if (!description && !referenceUrl && !fileId) continue;
      rows.push({ kind: str(formData, `evidence_kind_${index}`) || "qualification", description, referenceUrl, fileId });
    }
    const evidence = evidenceSchema.parse(rows);
    await talent.submitTalentApplication(actor, { statement: base.statement, evidence });
    refreshApp();
    redirect("/app/talent/profile?submitted=1");
  });
}

/* ── Proposals ────────────────────────────────────────────────────────── */

export async function submitProposalAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return mapped(formData, { baseMinor: "price" }, async () => {
    const actor = await requireMember();
    const requestId = id(formData, "requestId");
    const input = proposalSchema.parse({
      learningPlan: str(formData, "learningPlan"),
      scope: str(formData, "scope"),
      sessionCount: int(formData, "sessionCount"),
      sessionMinutes: int(formData, "sessionMinutes"),
      availabilityNote: str(formData, "availabilityNote"),
      baseMinor: amount(formData, "price", "price"),
      expiresInDays: int(formData, "expiresInDays") || 7,
    });
    const created = await requests.submitProposal(actor, requestId, input);
    refreshApp();
    redirect(`/app/talent/opportunities/${requestId}?sent=${created.moderationState}`);
  });
}

/* ── Payouts ──────────────────────────────────────────────────────────── */

export async function completePayoutOnboardingAction(): Promise<ActionState> {
  return run(null, async () => {
    const actor = await requireMember();
    const result = await payments.completePayoutOnboarding(actor);
    refreshApp();
    return {
      ok: true,
      message: result.simulated
        ? "Payout details set up with the simulated provider. No real bank details were collected and no money will move."
        : "Payout details set up.",
    };
  });
}

/* ── Service catalogue ────────────────────────────────────────────────── */

export async function saveListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return mapped(formData, { priceMinor: "price" }, async () => {
    const actor = await requireMember();
    const listingId = optional(formData, "listingId");
    const input = serviceListingSchema.parse({
      subjectSlug: str(formData, "subjectSlug"),
      title: str(formData, "title"),
      description: str(formData, "description"),
      outcomes: str(formData, "outcomes"),
      format: str(formData, "format"),
      sessionMinutes: int(formData, "sessionMinutes"),
      priceMinor: amount(formData, "price", "price"),
      cancellationTerms: optional(formData, "cancellationTerms"),
    });
    await talent.saveListing(actor, input, listingId ? idSchema.parse(listingId) : undefined);
    refreshApp();
    redirect("/app/talent/services?saved=1");
  });
}

export async function archiveListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await talent.archiveListing(actor, id(formData, "listingId"));
    refreshApp();
    return { ok: true, message: "Listing archived. It is no longer shown to learners." };
  });
}
