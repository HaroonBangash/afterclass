"use server";

import { redirect } from "next/navigation";
import {
  loginSchema,
  mfaCodeSchema,
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  registerSchema,
  tokenSchema,
} from "@afterclass/core";
import { identity, organisations } from "@afterclass/server";
import { checked, optional, run, str, type ActionState } from "@/lib/actions";
import { clearSessionCookie, getActor, homeFor, requestMeta, requireMember, safeNext, setSessionCookie } from "@/lib/session";

export async function signInAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const as = str(formData, "as");
    const input = loginSchema.parse({ email: str(formData, "email"), password: formData.get("password"), client: "web", as: as === "expert" || as === "client" ? as : undefined });
    const grant = await identity.login(input, await requestMeta());
    await setSessionCookie(grant.token, grant.expiresAt);
    if (grant.mfaEnrolmentRequired) redirect("/mfa/setup");
    if (grant.mfaRequired) redirect(`/mfa?next=${encodeURIComponent(safeNext(formData.get("next"), ""))}`);
    redirect(safeNext(formData.get("next"), grant.kind === "staff" ? "/ops" : "/app"));
  });
}

export async function signOutAction(): Promise<void> {
  const actor = await getActor();
  if (actor) await identity.logout(actor);
  await clearSessionCookie();
  redirect("/");
}

export async function registerAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const analyticsConsent = checked(formData, "analyticsConsent");
    const input = registerSchema.parse({
      email: str(formData, "email"),
      password: formData.get("password"),
      displayName: str(formData, "displayName"),
      dateOfBirth: str(formData, "dateOfBirth"),
      roleIntent: str(formData, "roleIntent") || "student",
      acceptPolicies: checked(formData, "acceptPolicies"),
      marketingConsent: checked(formData, "marketingConsent"),
      analyticsConsent,
      attribution: analyticsConsent
        ? { source: optional(formData, "utm_source"), medium: optional(formData, "utm_medium"), campaign: optional(formData, "utm_campaign") }
        : undefined,
    });
    await identity.register(input, await requestMeta());
    // The same screen whether or not the address was already registered.
    redirect("/register/check-email");
  });
}

export async function verifyEmailAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const { token } = tokenSchema.parse({ token: str(formData, "token") });
    await identity.verifyEmail(token, await requestMeta());
    const actor = await getActor();
    redirect(actor ? "/app?verified=1" : "/login?verified=1");
  });
}

export async function resendVerificationAction(): Promise<ActionState> {
  return run(null, async () => {
    const actor = await getActor();
    if (actor) await identity.resendVerification(actor);
    return { ok: true, message: "We have sent a new link. Check your inbox." };
  });
}

export async function forgotPasswordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const { email } = passwordResetRequestSchema.parse({ email: str(formData, "email") });
    await identity.requestPasswordReset(email, await requestMeta());
    return { ok: true, message: "If that address has an account, a reset link is on its way. It works once and expires in an hour." };
  });
}

export async function resetPasswordAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const input = passwordResetConfirmSchema.parse({ token: str(formData, "token"), password: formData.get("password") });
    await identity.resetPassword(input.token, input.password, await requestMeta());
    redirect("/login?reset=1");
  });
}

export async function verifyMfaAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await getActor();
    if (!actor) redirect("/login");
    const { code } = mfaCodeSchema.parse({ code: str(formData, "code") });
    await identity.verifyMfa(actor, code);
    redirect(safeNext(formData.get("next"), homeFor(actor)));
  });
}

export async function beginMfaSetupAction(): Promise<ActionState> {
  return run(null, async () => {
    const actor = await getActor();
    if (!actor) redirect("/login");
    const enrolment = await identity.beginMfaEnrolment(actor);
    return { ok: true, data: { secret: enrolment.secret, uri: enrolment.uri } };
  });
}

export async function confirmMfaSetupAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await getActor();
    if (!actor) redirect("/login");
    const { code } = mfaCodeSchema.parse({ code: str(formData, "code") });
    const { recoveryCodes } = await identity.confirmMfaEnrolment(actor, code);
    return { ok: true, message: "Two-step verification is on.", data: { recoveryCodes, home: homeFor(actor) } };
  });
}

export async function acceptStaffInviteAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const input = passwordResetConfirmSchema.parse({ token: str(formData, "token"), password: formData.get("password") });
    await identity.acceptStaffInvite(input.token, input.password, await requestMeta());
    redirect("/login?invited=1");
  });
}

export async function acceptOrgInvitationAction(_state: ActionState, formData: FormData): Promise<ActionState> {
  return run(formData, async () => {
    const actor = await requireMember();
    const { token } = tokenSchema.parse({ token: str(formData, "token") });
    const { orgId } = await organisations.acceptInvitation(actor, token);
    redirect(`/app/partner/${orgId}`);
  });
}
