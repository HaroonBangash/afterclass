/**
 * Loading the organisation for a partner page, and saying where it stands.
 *
 * `getOrg` proves — on the server, on every request — that the signed-in
 * member belongs to the organisation in the URL. Anyone else gets the same
 * 404 as for an organisation that does not exist.
 */
import { cache } from "react";
import { ORG_ROLE_LABEL, orgCan, type OrgPermission, type OrgRole, type StatusTone } from "@afterclass/core";
import { organisations } from "@afterclass/server";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Notice, StatusPill } from "@/components/ui/primitives";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";
import { respondToClarificationAction } from "./actions";

export type Org = Awaited<ReturnType<typeof organisations.getOrganisation>>;

export const getOrg = cache(async (orgIdParam: string): Promise<Org> => {
  const actor = await requireMember();
  const orgId = uuidOr404(orgIdParam);
  return loadOr404(() => organisations.getOrganisation(actor, orgId));
});

export const orgName = (org: Org): string => org.trading_name ?? org.legal_name;
export const can = (org: Org, permission: OrgPermission): boolean => orgCan(org.myRole, permission);
export const isApproved = (org: Org): boolean => org.status === "approved";

const STATUS: Record<string, { tone: StatusTone; label: string }> = {
  pending: { tone: "info", label: "Awaiting verification" },
  clarification: { tone: "warning", label: "More information needed" },
  approved: { tone: "positive", label: "Verified" },
  rejected: { tone: "danger", label: "Not approved" },
  suspended: { tone: "danger", label: "Suspended" },
};

export function OrgStatusPill({ org }: { org: Org }) {
  const status = STATUS[org.status] ?? { tone: "neutral" as const, label: org.status };
  return <StatusPill tone={status.tone}>{status.label}</StatusPill>;
}

export function RolePill({ role }: { role: OrgRole }) {
  return <StatusPill tone="neutral">{ORG_ROLE_LABEL[role]}</StatusPill>;
}

/** Shown on every partner page until the organisation is verified and in good standing. */
export function OrgStatusBanner({ org }: { org: Org }) {
  if (org.status === "approved") return null;
  const owner = org.myRole === "owner";
  if (org.status === "pending") {
    return (
      <Notice tone="info" title="Your organisation is awaiting verification" className="mb-6">
        A person on our team is checking the business, its public service offering and how learners authorise support. You do not need to do anything; we will notify the
        owner. Until then you can look around, but you cannot add learners, post requests or pay. We cannot promise a decision time.
      </Notice>
    );
  }
  if (org.status === "clarification") {
    return (
      <Notice tone="warning" title="We need a little more information about your organisation" className="mb-6">
        {org.status_reason ? <p className="whitespace-pre-line">{org.status_reason}</p> : null}
        {owner ? (
          <ActionForm action={respondToClarificationAction} className="mt-4 max-w-2xl space-y-3 rounded-lg bg-white p-4 text-ink">
            <input type="hidden" name="orgId" value={org.id} />
            <TextArea name="statement" label="Your reply" required rows={4} hint="Our verification team will read this and pick the review back up." />
            <SubmitButton size="sm" pendingLabel="Sending…">
              Send reply
            </SubmitButton>
          </ActionForm>
        ) : (
          <p className="mt-2 text-sm">The organisation&rsquo;s owner can reply to this from here.</p>
        )}
      </Notice>
    );
  }
  if (org.status === "rejected") {
    return (
      <Notice
        tone="danger"
        title="This organisation&rsquo;s application was not approved"
        className="mb-6"
        action={
          <ButtonLink href={`/app/support/new?category=account&org=${org.id}&subject=${encodeURIComponent("Appeal: organisation not approved")}`} size="sm" variant="secondary">
            Ask us to look again
          </ButtonLink>
        }
      >
        {org.status_reason ? <p className="whitespace-pre-line">{org.status_reason}</p> : null}
        <p className="mt-1 text-sm">It cannot add learners, post requests or pay. If you think we misunderstood your services, tell us and a different reviewer will look.</p>
      </Notice>
    );
  }
  return (
    <Notice
      tone="danger"
      title="This organisation is suspended"
      className="mb-6"
      action={
        <ButtonLink href={`/app/support/new?category=account&org=${org.id}`} size="sm" variant="secondary">
          Contact support
        </ButtonLink>
      }
    >
      {org.status_reason ? <p className="whitespace-pre-line">{org.status_reason}</p> : null}
      <p className="mt-1 text-sm">New requests and payments are paused while our team reviews the account. Bookings already under way are being handled by a member of staff.</p>
    </Notice>
  );
}

/** For a section this member's role does not include. Says so plainly instead of failing. */
export function NotForYourRole({ org, what, who }: { org: Org; what: string; who: string }) {
  return (
    <Notice tone="info" title={`${what} is not part of your role`}>
      You are signed in as <strong>{ORG_ROLE_LABEL[org.myRole]}</strong> for {orgName(org)}. {who} If you need access, ask the organisation&rsquo;s owner to change your role.
    </Notice>
  );
}
