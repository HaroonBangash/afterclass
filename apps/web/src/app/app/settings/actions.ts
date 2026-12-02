"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  NOTIFICATION_CATEGORY_VALUES,
  accountDeletionSchema,
  changePasswordSchema,
  consentSchema,
  idSchema,
  profileUpdateSchema,
} from "@afterclass/core";
import { identity, moderation, notifications } from "@afterclass/server";
import { z } from "zod";
import { checked, list, optional, run, str, type ActionState } from "@/lib/actions";
import { clearSessionCookie, requireActor, requireMember } from "@/lib/session";

const refresh = () => revalidatePath("/app", "layout");

export async function updateProfileAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = profileUpdateSchema.parse({
      displayName: str(formData, "displayName"),
      bio: optional(formData, "bio"),
      country: optional(formData, "country"),
      timezone: optional(formData, "timezone"),
      studyLevel: optional(formData, "studyLevel"),
      institution: optional(formData, "institution"),
      interests: list(formData, "interests"),
    });
    await identity.updateProfile(actor, input);
    refresh();
    return { ok: true, message: "Profile saved." };
  });
}

export async function changePasswordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireActor();
    const input = changePasswordSchema.parse({ currentPassword: formData.get("currentPassword"), newPassword: formData.get("newPassword") });
    await identity.changePassword(actor, input.currentPassword, input.newPassword);
    return { ok: true, message: "Password changed. Your other devices have been signed out." };
  });
}

export async function revokeSessionAction(formData: FormData): Promise<void> {
  const actor = await requireActor();
  await identity.revokeSession(actor, idSchema.parse(str(formData, "sessionId")));
  refresh();
}

export async function disableMfaAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    await identity.disableMfa(actor, String(formData.get("password") ?? ""));
    refresh();
    return { ok: true, message: "Two-step verification is off." };
  });
}

export async function updateNotificationPreferencesAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const preferences = NOTIFICATION_CATEGORY_VALUES.map((category) => ({
      category,
      inApp: checked(formData, `${category}.inApp`),
      email: checked(formData, `${category}.email`),
      push: checked(formData, `${category}.push`),
    }));
    await notifications.setNotificationPreferences(actor, preferences);
    refresh();
    return { ok: true, message: "Notification preferences saved." };
  });
}

export async function updateConsentAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = consentSchema.parse({ marketingConsent: checked(formData, "marketingConsent"), analyticsConsent: checked(formData, "analyticsConsent") });
    await identity.updateConsent(actor, input);
    refresh();
    return { ok: true, message: "Your choices have been saved." };
  });
}

export async function deleteAccountAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const input = accountDeletionSchema.parse({ password: formData.get("password"), confirm: str(formData, "confirm"), reason: optional(formData, "reason") });
    await identity.deleteAccount(actor, input.password, input.reason);
    await clearSessionCookie();
    redirect("/?account=deleted");
  });
}

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const actor = await requireMember();
  await notifications.markNotificationRead(actor, idSchema.parse(str(formData, "notificationId")));
  refresh();
  const link = str(formData, "link");
  if (link.startsWith("/") && !link.startsWith("//")) redirect(link);
}

export async function markAllNotificationsReadAction(): Promise<void> {
  const actor = await requireMember();
  await notifications.markAllNotificationsRead(actor);
  refresh();
}

export async function submitAppealAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireActor();
    const input = z
      .object({
        objectType: z.enum(["moderation_case", "verification_case", "request", "account"]),
        objectId: idSchema,
        statement: z.string().trim().min(20, "Tell us a little more (at least 20 characters)").max(3000),
      })
      .parse({ objectType: str(formData, "objectType"), objectId: str(formData, "objectId"), statement: str(formData, "statement") });
    await moderation.submitAppeal(actor, input);
    refresh();
    return { ok: true, message: "Appeal sent. A different member of our team will review the decision." };
  });
}
