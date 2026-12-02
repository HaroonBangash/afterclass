"use server";

/**
 * Server actions for the partner (organisation) workspace. The organisation
 * id always travels as untrusted form input; the domain service proves the
 * member's membership and role for that organisation on every call.
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { idSchema, learnerRefSchema, orgApplicationSchema, orgInviteSchema, orgMemberRoleSchema, orgSettingsSchema, reasonSchema } from "@afterclass/core";
import { organisations } from "@afterclass/server";
import { z } from "zod";
import { checked, optional, run, str, type ActionState } from "@/lib/actions";
import { requireMember } from "@/lib/session";

const refreshApp = () => revalidatePath("/app", "layout");
const id = (formData: FormData, key: string): string => idSchema.parse(str(formData, key));

/* ── Application ──────────────────────────────────────────────────────── */

export async function applyOrganisationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = orgApplicationSchema.parse({
      legalName: str(formData, "legalName"),
      tradingName: optional(formData, "tradingName"),
      country: str(formData, "country"),
      orgType: str(formData, "orgType"),
      website: str(formData, "website"),
      registrationNumber: optional(formData, "registrationNumber"),
      serviceDescription: str(formData, "serviceDescription"),
      learnerAuthorisationProcess: str(formData, "learnerAuthorisationProcess"),
      representativeRole: str(formData, "representativeRole"),
      billingEmail: str(formData, "billingEmail"),
      authorityConfirmed: checked(formData, "authorityConfirmed"),
      integrityConfirmed: checked(formData, "integrityConfirmed"),
    });
    const { orgId } = await organisations.applyAsOrganisation(actor, input);
    refreshApp();
    redirect(`/app/partner/${orgId}?applied=1`);
  });
}

export async function respondToClarificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { statement } = z.object({ statement: z.string().trim().min(20, "Please answer in at least a sentence or two").max(3000) }).parse({ statement: str(formData, "statement") });
    await organisations.respondToOrgClarification(actor, id(formData, "orgId"), statement);
    refreshApp();
    return { ok: true, message: "Thank you. Your reply is with our verification team." };
  });
}

export async function updateOrgSettingsAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = orgSettingsSchema.parse({
      tradingName: optional(formData, "tradingName"),
      website: str(formData, "website"),
      billingEmail: str(formData, "billingEmail"),
      billingAddress: optional(formData, "billingAddress"),
      vatNumber: optional(formData, "vatNumber"),
    });
    await organisations.updateOrganisationSettings(actor, id(formData, "orgId"), input);
    refreshApp();
    return { ok: true, message: "Billing details saved." };
  });
}

/* ── Learner references ───────────────────────────────────────────────── */

export async function createLearnerRefAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = learnerRefSchema.parse({
      label: optional(formData, "label"),
      purpose: str(formData, "purpose"),
      authorityBasis: str(formData, "authorityBasis"),
      authorityReference: str(formData, "authorityReference"),
      institutionalLimits: str(formData, "institutionalLimits"),
      dataSharingBasis: str(formData, "dataSharingBasis"),
      adultConfirmed: checked(formData, "adultConfirmed"),
      learnerInformed: checked(formData, "learnerInformed"),
      authorityExpiresAt: optional(formData, "authorityExpiresAt"),
    });
    const created = await organisations.createLearnerRef(actor, id(formData, "orgId"), input);
    refreshApp();
    return { ok: true, message: `Learner reference ${created.pseudonym} created. You can now post a request for this learner.` };
  });
}

export async function revokeLearnerRefAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { reason } = reasonSchema.parse({ reason: str(formData, "reason") });
    await organisations.revokeLearnerRef(actor, id(formData, "orgId"), id(formData, "learnerRefId"), reason);
    refreshApp();
    return { ok: true, message: "Authority withdrawn. No new requests can be made for this learner." };
  });
}

/* ── Preferred talent ─────────────────────────────────────────────────── */

export async function addPreferredTalentAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  const note = str(formData, "note").slice(0, 300) || undefined;
  await organisations.addPreferredTalent(actor, id(formData, "orgId"), id(formData, "talentId"), note);
  refreshApp();
}

export async function savePreferredNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { note } = z.object({ note: z.string().trim().max(300) }).parse({ note: str(formData, "note") });
    await organisations.addPreferredTalent(actor, id(formData, "orgId"), id(formData, "talentId"), note || undefined);
    refreshApp();
    return { ok: true, message: "Note saved." };
  });
}

export async function removePreferredTalentAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await organisations.removePreferredTalent(actor, id(formData, "orgId"), id(formData, "talentId"));
  refreshApp();
}

/* ── Team ─────────────────────────────────────────────────────────────── */

export async function inviteMemberAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = orgInviteSchema.parse({ email: str(formData, "email"), role: str(formData, "role") });
    // The single-use token goes to the invitee by email only; it is never shown to the inviter.
    await organisations.inviteMember(actor, id(formData, "orgId"), input);
    refreshApp();
    return { ok: true, message: `Invitation sent to ${input.email}. It works once and expires in 7 days.` };
  });
}

export async function revokeInvitationAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await organisations.revokeInvitation(actor, id(formData, "orgId"), id(formData, "invitationId"));
  refreshApp();
}

export async function changeMemberRoleAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { role } = orgMemberRoleSchema.parse({ role: str(formData, "role") });
    await organisations.changeMemberRole(actor, id(formData, "orgId"), id(formData, "accountId"), role);
    refreshApp();
    return { ok: true, message: "Role updated." };
  });
}

export async function revokeMemberAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await organisations.revokeMember(actor, id(formData, "orgId"), id(formData, "accountId"));
    refreshApp();
    return { ok: true, message: "Access removed. They lose access immediately." };
  });
}
