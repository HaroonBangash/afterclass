import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ORG_ROLE_LABEL, staffCan, type OrgRole } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { NotesPanel, Panel, ReasonAction, StatePill, humanise, load } from "@/components/ops/ui";
import { DefinitionList, Notice, PageHeader, Stat } from "@/components/ui/primitives";
import { dateTime, isUuid } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addAccountNoteAction, setAccountSuspendedAction } from "../../actions";

export const metadata: Metadata = { title: "Account" };

const ASSURANCE: Record<string, string> = {
  self_declared_dob: "Self-declared date of birth (18+)",
  verified_document: "Verified with a document",
  staff_confirmed: "Confirmed by staff",
};

export default async function AccountPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("users.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const account = await load(admin.getAccountDetail(actor, id));
  const canSuspend = staffCan(actor.staffRoles, "users.suspend") && account.id !== actor.accountId && (account.kind !== "staff" || staffCan(actor.staffRoles, "staff.manage"));

  return (
    <>
      <PageHeader
        back={{ href: "/ops/people", label: "Accounts" }}
        eyebrow={account.kind === "staff" ? "Staff identity" : "Member account"}
        title={account.display_name}
        actions={
          <>
            <StatePill state={account.status} />
            {canSuspend && account.status === "active" ? (
              <ReasonAction
                label="Suspend account"
                title={`Suspend ${account.display_name}`}
                description="Ends every session, hides any specialist profile from discovery, withdraws open proposals and holds payouts that have not left yet for finance review. Bookings in progress are not cancelled automatically."
                action={setAccountSuspendedAction}
                hidden={{ id: account.id, suspend: "true" }}
                variant="danger"
                reasonHint="At least 10 characters. Recorded in the audit log; the member can appeal."
              />
            ) : null}
            {canSuspend && account.status === "suspended" ? (
              <ReasonAction label="Reinstate account" title={`Reinstate ${account.display_name}`} action={setAccountSuspendedAction} hidden={{ id: account.id, suspend: "false" }} variant="primary" reasonHint="At least 10 characters." />
            ) : null}
          </>
        }
      />

      {account.status === "suspended" ? (
        <Notice tone="danger" title="This account is suspended" className="mb-5">
          {account.status_reason ?? "No reason recorded."}
        </Notice>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Requests posted" value={account.activity.requests} />
        <Stat label="Bookings as buyer" value={account.activity.bookings_bought} />
        <Stat label="Bookings as specialist" value={account.activity.bookings_taught} />
        <Stat label="Community posts" value={account.activity.posts} />
        <Stat label="Open cases" value={account.activity.open_cases} tone={account.activity.open_cases > 0 ? "peach" : undefined} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="Account">
            <DefinitionList
              items={[
                { term: "Email", value: account.email },
                { term: "Email verified", value: account.email_verified_at ? dateTime(account.email_verified_at) : "Not yet" },
                { term: "Age assurance", value: account.age_assurance_method ? (ASSURANCE[account.age_assurance_method] ?? account.age_assurance_method) : "—" },
                { term: "Country", value: account.country ?? "—" },
                { term: "Time zone", value: account.timezone },
                { term: "Joined", value: dateTime(account.created_at) },
                { term: "Last sign-in", value: account.last_login_at ? dateTime(account.last_login_at) : "Never" },
              ]}
            />
          </Panel>

          <Panel title="Roles and workspaces">
            <ul className="space-y-2">
              {account.roles.map((role) => (
                <li key={role.role} className="flex items-center justify-between gap-3">
                  <span className="font-semibold">{humanise(role.role)}</span>
                  <StatePill state={role.status} />
                </li>
              ))}
              {account.talent_status ? (
                <li className="flex items-center justify-between gap-3">
                  <span className="font-semibold">Talent profile</span>
                  <StatePill state={account.talent_status} />
                </li>
              ) : null}
              {account.memberships.map((membership) => (
                <li key={membership.org_id} className="flex items-center justify-between gap-3">
                  <span>
                    <Link href={`/ops/organisations/${membership.org_id}`} className="link">
                      {membership.org_name}
                    </Link>{" "}
                    <span className="text-muted-ink">· {ORG_ROLE_LABEL[membership.role as OrgRole] ?? membership.role}</span>
                  </span>
                  <StatePill state={membership.status === "revoked" ? "removed" : membership.status} label={humanise(membership.status)} />
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Conduct">
            <DefinitionList
              items={[
                { term: "Moderation cases upheld", value: String(account.moderation.upheld) },
                { term: "Moderation cases open", value: String(account.moderation.open) },
              ]}
            />
            {account.moderation.upheld >= 2 ? (
              <Notice tone="warning" className="mt-3" title="Repeat violations">
                Two or more moderation cases about this member were upheld.
              </Notice>
            ) : null}
          </Panel>
        </div>
        <NotesPanel notes={account.notes} action={addAccountNoteAction} hiddenName="id" hiddenValue={account.id} title="Staff notes on this account" />
      </div>
      <p className="mt-5 text-sm text-muted-ink">Opening this page is recorded in the audit log.</p>
    </>
  );
}
