"use server";

/**
 * Server actions for the operations console.
 *
 * Every action resolves the staff session again (`requireStaff`) and then
 * calls a domain service with that actor. The services are the authority:
 * they check the permission once more, apply the rule (for example "you
 * cannot decide your own case") and write the audit event.
 */
import { revalidatePath } from "next/cache";
import { notFound, redirect } from "next/navigation";
import {
  STAFF_ROLES,
  changePasswordSchema,
  disputeResolutionSchema,
  feeScheduleSchema,
  invalid,
  moderationActionSchema,
  moderationDecisionSchema,
  reasonSchema,
  settingUpdateSchema,
  staffInviteSchema,
  suspendSchema,
  ticketReplySchema,
  verificationDecisionSchema,
  type StaffRole,
} from "@afterclass/core";
import { admin, automation, bookings, fees, files, identity, moderation, payments, requests, support, verification } from "@afterclass/server";
import { z } from "zod";
import { checked, list, optional, pounds, run, str, type ActionState } from "@/lib/actions";
import { isUuid } from "@/lib/format";
import { requireStaff } from "@/lib/session";

function id(formData: FormData, key = "id"): string {
  const value = str(formData, key);
  if (!isUuid(value)) notFound();
  return value;
}

/** Every decision needs a written reason. Checked here first so the message is plain rather than a schema error. */
function reasonOf(formData: FormData, minimum = 5): string {
  const reason = str(formData, "reason");
  if (reason.length < minimum) {
    throw invalid("Write a reason before recording this. It is stored with the decision in the audit log.", {
      reason: `Give a reason of at least ${minimum} characters`,
    });
  }
  return reason;
}

const refresh = () => revalidatePath("/ops", "layout");
const noteSchema = z.object({ body: z.string().trim().min(3, "Write a short note").max(2000) });

/* ── Verification ─────────────────────────────────────────────────────── */

export async function decideVerificationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("verification.review");
    const caseId = id(formData);
    const input = verificationDecisionSchema.parse({ decision: str(formData, "decision"), reason: reasonOf(formData) });
    // The skills checklist is only present for specialist applications.
    const verifiedSkills = formData.has("skillChoice") ? list(formData, "skills") : undefined;
    if (input.decision === "approve" && verifiedSkills && verifiedSkills.length === 0) {
      return { ok: false, message: "Tick at least one skill the evidence supports, or do not approve the application." };
    }
    await verification.decideVerification(actor, caseId, { ...input, verifiedSkills: input.decision === "approve" ? verifiedSkills : undefined });
    refresh();
    redirect("/ops/verification?decided=1");
  });
}

export async function addVerificationNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("verification.review");
    await verification.addVerificationNote(actor, id(formData), noteSchema.parse({ body: str(formData, "body") }).body);
    refresh();
  });
}

/** Mints a five-minute link bound to this staff member and sends the browser to it. Access is audited by the service. */
export async function downloadEvidenceAction(formData: FormData): Promise<void> {
  const actor = await requireStaff("verification.review");
  const link = await files.createDownloadLink(actor, id(formData, "fileId"));
  redirect(link.url);
}

/* ── Requests, proposals, listings ────────────────────────────────────── */

export async function decideRequestAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("requests.moderate");
    const input = moderationDecisionSchema.parse({ decision: str(formData, "decision"), reason: reasonOf(formData) });
    await requests.decideRequest(actor, id(formData), input);
    refresh();
    redirect("/ops/requests?decided=1");
  });
}

export async function decideProposalAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("proposals.moderate");
    const input = z.object({ decision: z.enum(["approve", "reject"]), reason: reasonSchema.shape.reason }).parse({
      decision: str(formData, "decision"),
      reason: reasonOf(formData),
    });
    await requests.decideProposal(actor, id(formData), input);
    refresh();
    return { ok: true, message: input.decision === "approve" ? "Proposal approved. The buyer can now see it." : "Proposal rejected and the specialist notified." };
  });
}

export async function decideListingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("listings.moderate");
    const input = z.object({ decision: z.enum(["approve", "reject"]), reason: reasonSchema.shape.reason }).parse({
      decision: str(formData, "decision"),
      reason: reasonOf(formData),
    });
    await moderation.decideListing(actor, id(formData), input);
    refresh();
    return { ok: true, message: input.decision === "approve" ? "Listing published." : "Listing rejected and the specialist notified." };
  });
}

/* ── Moderation and appeals ───────────────────────────────────────────── */

export async function decideModerationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("reports.handle");
    const input = moderationActionSchema.parse({ action: str(formData, "action"), reason: reasonOf(formData) });
    await moderation.decideModerationCase(actor, id(formData), input);
    refresh();
    return { ok: true, message: input.action === "escalate" ? "Escalated. The case stays open at urgent priority." : "Decision recorded." };
  });
}

export async function addModerationNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("reports.handle");
    await moderation.addModerationNote(actor, id(formData), noteSchema.parse({ body: str(formData, "body") }).body);
    refresh();
  });
}

export async function decideAppealAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("reports.handle");
    const input = z.object({ outcome: z.enum(["uphold", "decline"]), reason: reasonSchema.shape.reason }).parse({
      outcome: str(formData, "outcome"),
      reason: reasonOf(formData),
    });
    await moderation.decideAppeal(actor, id(formData), { uphold: input.outcome === "uphold", reason: input.reason });
    refresh();
    return { ok: true, message: input.outcome === "uphold" ? "Appeal upheld." : "Appeal declined." };
  });
}

/* ── Bookings ─────────────────────────────────────────────────────────── */

export async function confirmCompletionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("bookings.confirm_completion");
    await bookings.confirmCompletionByStaff(actor, id(formData), reasonSchema.parse({ reason: reasonOf(formData) }).reason);
    refresh();
    return { ok: true, message: "Completion confirmed. The payout is now eligible for finance to release." };
  });
}

/* ── Disputes and refunds ─────────────────────────────────────────────── */

export async function assignCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("disputes.triage");
    await payments.assignCase(actor, id(formData));
    refresh();
    return { ok: true, message: "Assigned to you and marked as investigating." };
  });
}

export async function addCaseNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("disputes.view");
    await payments.addCaseNote(actor, id(formData), noteSchema.parse({ body: str(formData, "body") }).body);
    refresh();
  });
}

export async function resolveCaseAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.refund");
    const outcome = str(formData, "outcome");
    const refundMinor = outcome === "partial_refund" ? pounds(formData, "refund") : undefined;
    if (outcome === "partial_refund" && !Number.isSafeInteger(refundMinor)) {
      return { ok: false, message: "Enter the refund amount in pounds, for example 26.25.", fields: { refund: "Enter an amount such as 26.25" } };
    }
    const input = disputeResolutionSchema.parse({ outcome, refundMinor, reason: reasonOf(formData) });
    await payments.resolveCase(actor, id(formData), input);
    refresh();
    return { ok: true, message: "Decision recorded. Both parties have been notified." };
  });
}

/* ── Finance ──────────────────────────────────────────────────────────── */

export async function releaseTransferAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.payout");
    await payments.releaseTransfer(actor, id(formData));
    refresh();
    return { ok: true, message: "Payout released to the provider." };
  });
}

export async function holdTransferAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.payout");
    const hold = str(formData, "hold") === "true";
    await payments.setTransferHold(actor, id(formData), hold, reasonSchema.parse({ reason: reasonOf(formData) }).reason);
    refresh();
    return { ok: true, message: hold ? "Payout put on hold." : "Hold released." };
  });
}

export async function retryTransferAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.payout");
    await payments.retryFailedTransfer(actor, id(formData), reasonSchema.parse({ reason: reasonOf(formData) }).reason);
    refresh();
    return { ok: true, message: "Payout is eligible again. Release it when you are ready." };
  });
}

export async function resolveExceptionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.reconcile");
    await payments.resolveFinanceException(actor, id(formData), reasonSchema.parse({ reason: reasonOf(formData) }).reason);
    refresh();
    return { ok: true, message: "Exception marked as resolved." };
  });
}

export async function runReconciliationAction(): Promise<ActionState> {
  return run(null, async () => {
    const actor = await requireStaff("finance.reconcile");
    const report = await payments.runReconciliation(actor);
    refresh();
    return {
      ok: true,
      message:
        report.mismatches.length === 0
          ? `Reconciled: ${report.checkedPayments} payments, ${report.checkedRefunds} refunds and ${report.checkedTransfers} payouts agree with the provider.`
          : `${report.mismatches.length} mismatch${report.mismatches.length === 1 ? "" : "es"} found and raised as finance exceptions.`,
      data: { mismatches: report.mismatches },
    };
  });
}

export async function createFeeScheduleAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("finance.commission");
    const toBps = (key: string) => Math.round(Number.parseFloat(str(formData, key)) * 100);
    const input = feeScheduleSchema.parse({
      talentFeeBps: toBps("talentPercent"),
      buyerFeeBps: toBps("buyerPercent"),
      appliesTo: str(formData, "appliesTo") || "all",
      reason: reasonOf(formData),
    });
    await fees.createFeeSchedule(actor, input);
    refresh();
    return { ok: true, message: "New fee schedule saved. It applies to bookings created from now on; existing bookings keep their agreed price." };
  });
}

/* ── People and organisations ─────────────────────────────────────────── */

export async function setAccountSuspendedAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("users.suspend");
    const { reason } = suspendSchema.parse({ reason: reasonOf(formData, 10) });
    const accountId = id(formData);
    if (str(formData, "suspend") === "true") await admin.suspendAccount(actor, accountId, reason);
    else await admin.reinstateAccount(actor, accountId, reason);
    refresh();
    return { ok: true, message: str(formData, "suspend") === "true" ? "Account suspended and all sessions ended." : "Account reinstated." };
  });
}

export async function addAccountNoteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("users.view");
    await admin.addAccountNote(actor, id(formData), noteSchema.parse({ body: str(formData, "body") }).body);
    refresh();
  });
}

export async function setOrganisationSuspendedAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("users.suspend");
    const { reason } = suspendSchema.parse({ reason: reasonOf(formData, 10) });
    const suspend = str(formData, "suspend") === "true";
    await admin.setOrganisationSuspended(actor, id(formData), suspend, reason);
    refresh();
    return { ok: true, message: suspend ? "Organisation suspended. New procurement is paused." : "Organisation reinstated." };
  });
}

/* ── Support ──────────────────────────────────────────────────────────── */

export async function replyTicketAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("support.handle");
    const input = ticketReplySchema.parse({ body: str(formData, "body"), internal: checked(formData, "internal") });
    await support.replyToTicket(actor, id(formData), input);
    refresh();
    return { ok: true, message: input.internal ? "Internal note added." : "Reply sent." };
  });
}

export async function updateTicketAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("support.handle");
    const input = z
      .object({
        status: z.enum(["open", "waiting_on_member", "resolved", "closed"]).optional(),
        priority: z.enum(["normal", "high", "urgent"]).optional(),
        assignToMe: z.boolean(),
      })
      .parse({ status: optional(formData, "status"), priority: optional(formData, "priority"), assignToMe: checked(formData, "assignToMe") });
    await support.updateTicket(actor, id(formData), input);
    refresh();
    return { ok: true, message: "Ticket updated." };
  });
}

/* ── Settings, staff, automation ──────────────────────────────────────── */

export async function updateSettingAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("settings.manage");
    const input = settingUpdateSchema.parse({ key: str(formData, "key"), value: str(formData, "value"), reason: reasonOf(formData) });
    await admin.updateSetting(actor, input.key, input.value, input.reason);
    refresh();
    return { ok: true, message: "Setting saved." };
  });
}

export async function inviteStaffAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("staff.manage");
    const input = staffInviteSchema.parse({ email: str(formData, "email"), displayName: str(formData, "displayName"), roles: list(formData, "roles") });
    await identity.createStaffAccount(input, actor);
    refresh();
    return { ok: true, message: `Invitation sent to ${input.email}. They set their own password and must enrol two-step verification at first sign-in.` };
  });
}

export async function setStaffRolesAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("staff.manage");
    const roles = list(formData, "roles").filter((role): role is StaffRole => (STAFF_ROLES as readonly string[]).includes(role));
    const { reason } = reasonSchema.parse({ reason: reasonOf(formData) });
    await admin.setStaffRoles(actor, id(formData), roles, reason);
    refresh();
    return { ok: true, message: "Roles updated. Their existing sessions were ended so the change applies immediately." };
  });
}

export async function replayOutboxAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("automation.manage");
    await automation.replayOutboxEvent(actor, id(formData), reasonSchema.parse({ reason: reasonOf(formData) }).reason);
    refresh();
    return { ok: true, message: "Event queued for delivery again." };
  });
}

export async function createAutomationKeyAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("automation.manage");
    const input = z
      .object({ name: z.string().trim().min(3, "Give the key a name").max(80), scopes: z.array(z.enum(automation.AUTOMATION_SCOPES)).min(1, "Choose at least one scope") })
      .parse({ name: str(formData, "name"), scopes: list(formData, "scopes") });
    const created = await automation.createAutomationKey(actor, input);
    refresh();
    return { ok: true, message: "Key created. Copy it now: it is shown only once.", data: { key: created.key } };
  });
}

export async function revokeAutomationKeyAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("automation.manage");
    await automation.revokeAutomationKey(actor, id(formData));
    refresh();
    return { ok: true, message: "Key revoked." };
  });
}

/* ── The staff member's own account ───────────────────────────────────── */

export async function changeStaffPasswordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("ops.overview.view");
    const input = changePasswordSchema.parse({ currentPassword: formData.get("currentPassword"), newPassword: formData.get("newPassword") });
    await identity.changePassword(actor, input.currentPassword, input.newPassword);
    return { ok: true, message: "Password changed. Your other sessions were signed out." };
  });
}

export async function revokeStaffSessionAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireStaff("ops.overview.view");
    await identity.revokeSession(actor, id(formData));
    refresh();
    return { ok: true, message: "That session was signed out." };
  });
}
