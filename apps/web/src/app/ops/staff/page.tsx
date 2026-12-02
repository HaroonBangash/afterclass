import type { Metadata } from "next";
import { STAFF_PERMISSIONS, STAFF_ROLES, STAFF_ROLE_LABEL, STAFF_ROLE_PERMISSIONS } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { CheckGroup, Panel, ReasonAction, StatePill, TablePanel, humanise } from "@/components/ops/ui";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { PageHeader, StatusPill } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { inviteStaffAction, setStaffRolesAction } from "../actions";

export const metadata: Metadata = { title: "Staff and permissions" };

const ROLE_DETAIL: Record<string, string> = {
  admin: "Everything, including settings, staff and automation.",
  moderator: "Request, proposal, listing and community moderation.",
  support: "Tickets, dispute triage, confirming overdue completions.",
  finance: "Refund decisions, payouts, reconciliation, commission.",
  verifier: "Specialist and organisation verification only.",
};

export default async function StaffPage() {
  const actor = await requireStaff("staff.manage");
  const staff = await admin.listStaff(actor);

  return (
    <>
      <PageHeader
        title="Staff and permissions"
        lede="Staff identities are separate from member accounts, must use two-step verification, and get only the access their role needs."
      />

      <div className="mb-6 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Staff accounts">
          <ul className="divide-y divide-line">
            {staff.map((person) => (
              <li key={person.id} className="flex flex-wrap items-start justify-between gap-3 py-3.5">
                <div className="min-w-0">
                  <p className="font-bold">
                    {person.display_name} {person.id === actor.accountId ? <span className="font-normal text-muted-ink">(you)</span> : null}
                  </p>
                  <p className="break-all text-sm text-muted-ink">{person.email}</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {person.roles.map((role) => (
                      <StatusPill key={role} tone="info">
                        {STAFF_ROLE_LABEL[role]}
                      </StatusPill>
                    ))}
                    {person.status !== "active" ? <StatePill state={person.status} /> : null}
                    {person.invite_pending ? <StatusPill tone="warning">Invitation not accepted</StatusPill> : person.mfa_enrolled ? <StatusPill tone="positive">Two-step on</StatusPill> : <StatusPill tone="warning">Two-step not set up</StatusPill>}
                  </div>
                  <p className="mt-1 text-xs text-muted-ink">Last sign-in: {person.last_login_at ? dateTime(person.last_login_at) : "never"}</p>
                </div>
                <ReasonAction
                  label="Change roles"
                  title={`Roles for ${person.display_name}`}
                  description="Their current sessions are ended so the change applies at once. At least one active administrator must remain."
                  action={setStaffRolesAction}
                  hidden={{ id: person.id }}
                  submitLabel="Save roles"
                >
                  <CheckGroup
                    legend="Roles"
                    name="roles"
                    options={STAFF_ROLES.map((role) => ({ value: role, label: STAFF_ROLE_LABEL[role], detail: ROLE_DETAIL[role], defaultChecked: person.roles.includes(role) }))}
                  />
                </ReasonAction>
              </li>
            ))}
          </ul>
        </Panel>

        <Panel title="Invite a staff member">
          <ActionForm action={inviteStaffAction} className="space-y-4" resetOnSuccess>
            <Field name="displayName" label="Name" required autoComplete="off" />
            <Field name="email" label="Work email" type="email" required autoComplete="off" hint="Must not already be used by a member account." />
            <CheckGroup legend="Roles" name="roles" hint="Give the narrowest role that covers the job." options={STAFF_ROLES.map((role) => ({ value: role, label: STAFF_ROLE_LABEL[role], detail: ROLE_DETAIL[role] }))} />
            <SubmitButton pendingLabel="Sending…">Send invitation</SubmitButton>
          </ActionForm>
          <p className="mt-3 text-sm text-muted-ink">They receive a single-use link to set their own password (valid 72 hours) and must enrol an authenticator app before they can open the console.</p>
        </Panel>
      </div>

      <TablePanel title="What each role can do">
          <table className="w-full min-w-[44rem] border-collapse text-left text-[0.9375rem]">
            <caption className="sr-only">Permission matrix by staff role</caption>
            <thead>
              <tr className="border-y border-line bg-grape-wash">
                <th scope="col" className="px-5 py-2.5 text-sm font-bold text-muted-ink">
                  Permission
                </th>
                {STAFF_ROLES.map((role) => (
                  <th key={role} scope="col" className="px-3 py-2.5 text-center text-sm font-bold text-muted-ink">
                    {STAFF_ROLE_LABEL[role]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {STAFF_PERMISSIONS.map((permission) => (
                <tr key={permission}>
                  <th scope="row" className="px-5 py-2 font-normal">
                    {humanise(permission)}
                    <code className="ml-2 text-xs text-muted-ink">{permission}</code>
                  </th>
                  {STAFF_ROLES.map((role) => {
                    const allowed = STAFF_ROLE_PERMISSIONS[role].includes(permission);
                    return (
                      <td key={role} className="px-3 py-2 text-center">
                        {allowed ? (
                          <span className="font-bold text-success-ink">
                            <span aria-hidden>✓</span>
                            <span className="sr-only">Yes</span>
                          </span>
                        ) : (
                          <span className="text-muted-ink">
                            <span aria-hidden>–</span>
                            <span className="sr-only">No</span>
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
      </TablePanel>
      <p className="mt-3 text-sm text-muted-ink">The matrix is rendered from the same definition the server enforces. Separation of duties: a moderator cannot move money, finance cannot moderate, and nobody decides their own case.</p>
    </>
  );
}
