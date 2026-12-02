import type { Metadata } from "next";
import { ORG_ROLES, ORG_ROLE_LABEL, orgCan, type OrgPermission } from "@afterclass/core";
import { organisations } from "@afterclass/server";
import { DialogButton } from "@/components/ui/dialog";
import { ActionForm, Field, Select, SubmitButton } from "@/components/ui/form";
import { Card, DataTable, EmptyState, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { changeMemberRoleAction, inviteMemberAction, revokeInvitationAction, revokeMemberAction } from "@/features/partner/actions";
import { RolePill, can, getOrg, isApproved, orgName } from "@/features/partner/org";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Team" };

const ASSIGNABLE = ORG_ROLES.filter((role) => role !== "owner");

const CAPABILITIES: Array<{ label: string; permission: OrgPermission }> = [
  { label: "See learner references", permission: "org.learners.view" },
  { label: "Post and edit requests", permission: "org.requests.manage" },
  { label: "View requests and bookings", permission: "org.bookings.view" },
  { label: "Choose a proposal", permission: "org.proposals.select" },
  { label: "Message specialists", permission: "org.messages" },
  { label: "Pay for a booking", permission: "org.pay" },
  { label: "See invoices and payments", permission: "org.billing.view" },
  { label: "See spending totals", permission: "org.reports.view" },
  { label: "Manage the team and settings", permission: "org.team" },
];

const INVITE_STATE: Record<string, { tone: "info" | "positive" | "neutral" | "warning"; label: string }> = {
  pending: { tone: "info", label: "Waiting for them to accept" },
  accepted: { tone: "positive", label: "Accepted" },
  revoked: { tone: "neutral", label: "Cancelled" },
  expired: { tone: "warning", label: "Expired" },
};

function RoleTable() {
  return (
    <DataTable caption="What each role can do" columns={[{ label: "" }, ...ORG_ROLES.map((role) => ({ label: ORG_ROLE_LABEL[role] }))]}>
      {CAPABILITIES.map((capability) => (
        <tr key={capability.permission} className="border-b border-line last:border-0">
          <th scope="row" className="px-4 py-2.5 text-left font-semibold">
            {capability.label}
          </th>
          {ORG_ROLES.map((role) => {
            const allowed = orgCan(role, capability.permission);
            return (
              <td key={role} className="px-4 py-2.5">
                {/* A labelled glyph rather than visually hidden text, which would escape the table's scroll area on a phone. */}
                <span role="img" aria-label={allowed ? "Yes" : "No"}>
                  {allowed ? "✓" : "–"}
                </span>
              </td>
            );
          })}
        </tr>
      ))}
    </DataTable>
  );
}

export default async function PartnerTeamPage({ params }: PageProps<"/app/partner/[orgId]/team">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);

  if (!can(org, "org.team")) {
    return (
      <>
        <PageHeader title="Team" lede={`Who can do what for ${orgName(org)}.`} />
        <Notice tone="info" title="Only the owner manages the team" className="mb-8">
          You are signed in as <strong>{ORG_ROLE_LABEL[org.myRole]}</strong>. The owner invites people, changes roles and removes access. Ask them if your role needs to change.
        </Notice>
        <section aria-labelledby="roles">
          <SectionHeading id="roles">What each role can do</SectionHeading>
          <RoleTable />
        </section>
      </>
    );
  }

  const team = await organisations.listTeam(actor, org.id);
  const active = team.members.filter((member) => member.status === "active");
  const former = team.members.filter((member) => member.status !== "active");
  const approved = isApproved(org);

  return (
    <>
      <PageHeader title="Team" lede={`Who can act for ${orgName(org)}, and what each person can see. Give each person the smallest role that lets them do their job.`} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <section aria-labelledby="members">
            <SectionHeading id="members">Members</SectionHeading>
            <ul className="space-y-3">
              {active.map((member) => {
                const self = member.account_id === actor.accountId;
                return (
                  <li key={member.account_id} className="card p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-bold">
                          {member.display_name}
                          {self ? <span className="ml-2 text-sm font-semibold text-muted-ink">(you)</span> : null}
                        </h3>
                        <p className="break-all text-sm text-muted-ink">{member.email}</p>
                        <p className="text-sm text-muted-ink">Joined {date(member.created_at)}</p>
                      </div>
                      <RolePill role={member.role} />
                    </div>
                    {member.role === "owner" ? (
                      <p className="mt-3 text-sm text-muted-ink">
                        The owner has every permission. To pass ownership to someone else,{" "}
                        <a className="link" href={`/app/support/new?category=account&org=${org.id}&subject=${encodeURIComponent("Transfer organisation ownership")}`}>
                          ask our support team
                        </a>
                        , who will confirm it with both of you.
                      </p>
                    ) : (
                      <div className="mt-3 flex flex-wrap items-end gap-3">
                        <ActionForm action={changeMemberRoleAction} className="flex flex-wrap items-end gap-2">
                          <input type="hidden" name="orgId" value={org.id} />
                          <input type="hidden" name="accountId" value={member.account_id} />
                          <Select name="role" label={`Role for ${member.display_name}`} defaultValue={member.role} options={ASSIGNABLE.map((role) => ({ value: role, label: ORG_ROLE_LABEL[role] }))} />
                          <SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">
                            Change role
                          </SubmitButton>
                        </ActionForm>
                        <DialogButton label="Remove access" title={`Remove ${member.display_name} from ${orgName(org)}?`} variant="quiet" size="sm">
                          <ActionForm action={revokeMemberAction} className="space-y-4">
                            <input type="hidden" name="orgId" value={org.id} />
                            <input type="hidden" name="accountId" value={member.account_id} />
                            <p className="text-muted-ink">
                              They lose access to this organisation straight away. Their own AfterClass account is not affected, and you can invite them again later.
                            </p>
                            <SubmitButton variant="danger" pendingLabel="Removing…">
                              Remove access
                            </SubmitButton>
                          </ActionForm>
                        </DialogButton>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
            {former.length > 0 ? (
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold">Former members ({former.length})</summary>
                <ul className="mt-2 space-y-1 text-sm text-muted-ink">
                  {former.map((member) => (
                    <li key={member.account_id}>
                      {member.display_name} · {member.email} · was {ORG_ROLE_LABEL[member.role]}
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>

          <section aria-labelledby="invitations">
            <SectionHeading id="invitations">Invitations</SectionHeading>
            {team.invitations.length === 0 ? (
              <EmptyState title="No invitations sent" mark="✉">
                People you invite appear here until they accept.
              </EmptyState>
            ) : (
              <ul className="space-y-2.5">
                {team.invitations.map((invitation) => {
                  const state = INVITE_STATE[invitation.state] ?? { tone: "neutral" as const, label: invitation.state };
                  return (
                    <li key={invitation.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <p className="break-all font-semibold">{invitation.email}</p>
                        <p className="text-sm text-muted-ink">
                          {ORG_ROLE_LABEL[invitation.role as keyof typeof ORG_ROLE_LABEL] ?? invitation.role} · sent {date(invitation.created_at)}
                          {invitation.state === "pending" ? ` · expires ${date(invitation.expires_at)}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill tone={state.tone}>{state.label}</StatusPill>
                        {invitation.state === "pending" ? (
                          <form action={revokeInvitationAction}>
                            <input type="hidden" name="orgId" value={org.id} />
                            <input type="hidden" name="invitationId" value={invitation.id} />
                            <button type="submit" className="btn btn-quiet btn-sm">
                              Cancel<span className="sr-only"> invitation to {invitation.email}</span>
                            </button>
                          </form>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>

        <section aria-labelledby="invite">
          <SectionHeading id="invite">Invite someone</SectionHeading>
          {approved ? (
            <Card>
              <ActionForm action={inviteMemberAction} resetOnSuccess className="space-y-4">
                <input type="hidden" name="orgId" value={org.id} />
                <Field name="email" label="Work email address" type="email" required autoComplete="off" hint="They accept with an AfterClass account that uses this address." />
                <Select name="role" label="Role" required placeholder="Choose a role" options={ASSIGNABLE.map((role) => ({ value: role, label: ORG_ROLE_LABEL[role] }))} />
                <SubmitButton pendingLabel="Sending…">Send invitation</SubmitButton>
                <p className="text-sm text-muted-ink">The invitation link is emailed to them only. It works once and expires after 7 days.</p>
              </ActionForm>
            </Card>
          ) : (
            <Notice tone="info">You can invite your team once the organisation has been verified.</Notice>
          )}
        </section>
      </div>

      <section aria-labelledby="roles" className="mt-10">
        <SectionHeading id="roles">What each role can do</SectionHeading>
        <RoleTable />
      </section>
    </>
  );
}
