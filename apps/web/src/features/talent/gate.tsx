/**
 * Verification status, in words. A specialist is only ever described as
 * verified when `verification_status === "approved"`.
 */
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import type { StatusTone } from "@afterclass/core";
import type { Actor } from "@afterclass/server";
import { ButtonLink, EmptyState, Notice, StatusPill } from "@/components/ui/primitives";

export type TalentStatus = NonNullable<Actor["talentStatus"]>;

export const TALENT_STATUS_COPY: Record<TalentStatus, { tone: StatusTone; label: string; title: string; body: string; cta?: string }> = {
  draft: {
    tone: "warning",
    label: "Application not submitted",
    title: "Finish your application to get verified",
    body: "Complete your profile, add your skills and rate, then submit it with evidence of your qualifications. The next move is yours.",
    cta: "Continue my application",
  },
  pending: {
    tone: "info",
    label: "Awaiting verification",
    title: "Your application is with our verification team",
    body: "A person on our team is checking your evidence. You do not need to do anything; we will notify you. We cannot promise a decision time.",
  },
  clarification: {
    tone: "warning",
    label: "More information needed",
    title: "We have a question about your application",
    body: "Read the note from our verification team, update your profile or evidence, and submit it again. The next move is yours.",
    cta: "Read the note and reply",
  },
  rejected: {
    tone: "danger",
    label: "Not approved",
    title: "Your application was not approved",
    body: "You can read the reason on your profile, add stronger evidence and apply again, or ask us to look again.",
    cta: "See the reason",
  },
  suspended: {
    tone: "danger",
    label: "Suspended",
    title: "Your talent profile is suspended",
    body: "You are not listed and cannot send proposals while our team reviews your account. Contact support if you would like to appeal.",
  },
  approved: {
    tone: "positive",
    label: "Verified",
    title: "You are verified",
    body: "You can browse eligible opportunities and send proposals.",
  },
};

export function TalentStatusPill({ status }: { status: TalentStatus }) {
  const copy = TALENT_STATUS_COPY[status];
  return <StatusPill tone={copy.tone}>{copy.label}</StatusPill>;
}

/** Members who have never started a talent application are sent to the page that offers one. */
export function ensureTalentProfile(actor: Actor): TalentStatus {
  if (actor.talentStatus === null) redirect("/app/talent/profile");
  return actor.talentStatus;
}

export function TalentStatusBanner({ status, className }: { status: TalentStatus; className?: string }) {
  if (status === "approved") return null;
  const copy = TALENT_STATUS_COPY[status];
  return (
    <Notice
      tone={copy.tone}
      title={copy.title}
      className={className}
      action={
        copy.cta ? (
          <ButtonLink href="/app/talent/profile" size="sm" variant="secondary">
            {copy.cta}
          </ButtonLink>
        ) : status === "suspended" ? (
          <ButtonLink href="/app/support/new?category=account" size="sm" variant="secondary">
            Contact support
          </ButtonLink>
        ) : undefined
      }
    >
      {copy.body}
    </Notice>
  );
}

/** Shown in place of a feature that only verified specialists can use. */
export function AvailableOnceVerified({ status, feature, children }: { status: TalentStatus; feature: string; children?: ReactNode }) {
  const copy = TALENT_STATUS_COPY[status];
  return (
    <div className="space-y-5">
      <TalentStatusBanner status={status} />
      <EmptyState
        title={`${feature} open once you are verified`}
        mark="✓"
        action={
          copy.cta ? <ButtonLink href="/app/talent/profile">{copy.cta}</ButtonLink> : <ButtonLink href="/app/talent/profile" variant="secondary">View my profile</ButtonLink>
        }
      >
        {children ?? "Verification is done by a person, on evidence. Only verified specialists are shown to learners or can see learning requests."}
      </EmptyState>
    </div>
  );
}
