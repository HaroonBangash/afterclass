import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ORG_ROLE_LABEL, ORG_TYPES, staffCan, type OrgRole } from "@afterclass/core";
import { admin } from "@afterclass/server";
import { Panel, ReasonAction, StatePill, humanise, load } from "@/components/ops/ui";
import { DefinitionList, Notice, PageHeader, Stat } from "@/components/ui/primitives";
import { dateTime, isUuid } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { setOrganisationSuspendedAction } from "../../actions";

export const metadata: Metadata = { title: "Partner organisation" };

const text = (value: unknown): string => (typeof value === "string" && value.trim() !== "" ? value : "—");

export default async function OrganisationPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("users.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const org = await load(admin.getOrganisationDetail(actor, id));
  // The organisation's own columns come back as an open record alongside the typed members and activity.
  const fields = org as unknown as Record<string, unknown>;
  const canSuspend = staffCan(actor.staffRoles, "users.suspend");
  const name = text(fields.trading_name) !== "—" ? text(fields.trading_name) : text(fields.legal_name);
  const rejectedShare = org.activity.requests > 0 ? Math.round((org.activity.rejected_requests / org.activity.requests) * 100) : 0;

  return (
    <>
      <PageHeader
        back={{ href: "/ops/organisations", label: "Partner organisations" }}
        eyebrow={ORG_TYPES.find((t) => t.value === fields.org_type)?.label ?? text(fields.org_type)}
        title={name}
        actions={
          <>
            <StatePill state={org.status} />
            {canSuspend && org.status === "approved" ? (
              <ReasonAction
                label="Suspend organisation"
                title={`Suspend ${name}`}
                description="Pauses new procurement: open requests are withdrawn and the organisation cannot post or pay. Bookings already under way stay as they are for a person to review."
                action={setOrganisationSuspendedAction}
                hidden={{ id: org.id, suspend: "true" }}
                variant="danger"
                reasonHint="At least 10 characters. Recorded in the audit log."
              />
            ) : null}
            {canSuspend && org.status === "suspended" ? (
              <ReasonAction label="Reinstate" title={`Reinstate ${name}`} action={setOrganisationSuspendedAction} hidden={{ id: org.id, suspend: "false" }} variant="primary" reasonHint="At least 10 characters." />
            ) : null}
          </>
        }
      />

      {org.status === "suspended" || org.status === "rejected" || org.status === "clarification" ? (
        <Notice tone={org.status === "clarification" ? "warning" : "danger"} title={`Status: ${humanise(org.status)}`} className="mb-5">
          {text(fields.status_reason)}
        </Notice>
      ) : null}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Stat label="Learner references" value={org.activity.learners} />
        <Stat label="Requests" value={org.activity.requests} />
        <Stat label="Requests rejected" value={org.activity.rejected_requests} hint={org.activity.requests > 0 ? `${rejectedShare}% of requests` : undefined} tone={org.activity.rejected_requests > 0 ? "peach" : undefined} />
        <Stat label="Bookings" value={org.activity.bookings} />
        <Stat label="Share of 30-day GMV" value={`${org.gmvSharePct}%`} hint="Target: no partner above 30%" tone={org.gmvSharePct > 30 ? "peach" : undefined} />
      </div>
      {org.gmvSharePct > 30 ? (
        <Notice tone="warning" title="Concentration above the 30% guide" className="mb-5">
          This partner accounts for more than 30% of paid session value in the last 30 days. Low overall volume can make this figure jump; treat it as a prompt to look, not a breach.
        </Notice>
      ) : null}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Organisation">
          <DefinitionList
            items={[
              { term: "Legal name", value: text(fields.legal_name) },
              { term: "Trading name", value: text(fields.trading_name) },
              { term: "Country", value: text(fields.country) },
              { term: "Registration number", value: text(fields.registration_number) },
              {
                term: "Website",
                value:
                  typeof fields.website === "string" && fields.website ? (
                    <a href={fields.website} className="link break-all" target="_blank" rel="noreferrer noopener">
                      {fields.website}
                    </a>
                  ) : (
                    "—"
                  ),
              },
              { term: "Services offered", value: text(fields.service_description) },
              { term: "How learners authorise support", value: text(fields.learner_authorisation_process) },
              { term: "Representative's role", value: text(fields.representative_role) },
              { term: "Billing email", value: text(fields.billing_email) },
              { term: "Applied", value: dateTime(fields.created_at as string | null) },
              { term: "Approved", value: dateTime(fields.approved_at as string | null) },
            ]}
          />
        </Panel>
        <div className="space-y-5">
          <Panel title="Team">
            <ul className="space-y-2">
              {org.members.map((member) => (
                <li key={member.account_id} className="flex items-center justify-between gap-3">
                  <span>
                    <Link href={`/ops/people/${member.account_id}`} className="link">
                      {member.display_name}
                    </Link>{" "}
                    <span className="text-muted-ink">· {ORG_ROLE_LABEL[member.role as OrgRole] ?? member.role}</span>
                  </span>
                  <StatePill state={member.status === "revoked" ? "removed" : member.status} label={humanise(member.status)} />
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Compliance signals">
            <DefinitionList
              items={[
                { term: "Requests rejected at review", value: `${org.activity.rejected_requests} of ${org.activity.requests}` },
                { term: "Disputes on its bookings", value: String(org.activity.disputes) },
              ]}
            />
            <p className="mt-3 text-sm text-muted-ink">
              Partners are held to the same integrity standard as students. A pattern of rejected requests is a reason to review the organisation&rsquo;s eligibility.
            </p>
          </Panel>
        </div>
      </div>
      <p className="mt-5 text-sm text-muted-ink">Opening this page is recorded in the audit log.</p>
    </>
  );
}
