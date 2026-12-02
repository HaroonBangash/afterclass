import type { Metadata } from "next";
import Link from "next/link";
import { support } from "@afterclass/server";
import { ActionForm, Field, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, DefinitionList, EmptyState, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { updateOrgSettingsAction } from "@/features/partner/actions";
import { OrgStatusPill, RolePill, can, getOrg, orgName } from "@/features/partner/org";
import { date } from "@/lib/format";
import { tryLoad } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Organisation settings" };

const ORG_TYPE: Record<string, string> = {
  tutoring_company: "Tutoring company",
  training_provider: "Training provider",
  education_agency: "Education agency",
  university_service: "University service",
  employer: "Employer",
  charity: "Charity or non-profit",
  other: "Other",
};

const TICKET_TONE: Record<string, "info" | "warning" | "positive" | "neutral"> = {
  open: "info",
  in_progress: "info",
  waiting_on_member: "warning",
  resolved: "positive",
  closed: "neutral",
};

const words = (value: string): string => value.replace(/_/g, " ").replace(/^./, (letter) => letter.toUpperCase());

export default async function PartnerSettingsPage({ params }: PageProps<"/app/partner/[orgId]/settings">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const canEdit = can(org, "org.settings");
  const seesBilling = org.myRole === "owner" || org.myRole === "billing";
  const tickets = can(org, "org.support") ? ((await tryLoad(() => support.listMyTickets(actor, { orgId: org.id }))) ?? []) : [];

  return (
    <>
      <PageHeader title="Organisation settings" lede={`How ${orgName(org)} appears on AfterClass, where invoices go, and how to reach us.`} actions={<RolePill role={org.myRole} />} />

      <div className="grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="verified">
          <SectionHeading id="verified">Verification</SectionHeading>
          <Card>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-lg font-bold">{org.legal_name}</p>
              <OrgStatusPill org={org} />
            </div>
            <DefinitionList
              items={[
                { term: "Type", value: ORG_TYPE[org.org_type] ?? words(org.org_type) },
                { term: "Country", value: org.country },
                ...(org.registration_number ? [{ term: "Registration number", value: org.registration_number }] : []),
                { term: "Services offered", value: org.service_description },
                { term: "How learners authorise support", value: org.learner_authorisation_process },
                { term: "Representative", value: org.representative_role },
                { term: "Applied", value: date(org.created_at) },
                ...(org.approved_at ? [{ term: "Verified", value: date(org.approved_at) }] : []),
              ]}
            />
            <p className="mt-3 text-sm text-muted-ink">
              These details were checked by our verification team, so they cannot be edited here. If something has changed,{" "}
              <Link className="link" href={`/app/support/new?category=account&org=${org.id}&subject=${encodeURIComponent("Update organisation details")}`}>
                tell us
              </Link>{" "}
              and we will review it.
            </p>
          </Card>
        </section>

        <section aria-labelledby="billing">
          <SectionHeading id="billing">Trading name and billing</SectionHeading>
          {canEdit ? (
            <Card>
              <ActionForm action={updateOrgSettingsAction} className="space-y-4">
                <input type="hidden" name="orgId" value={org.id} />
                <Field name="tradingName" label="Trading name" maxLength={120} defaultValue={org.trading_name ?? ""} hint="Shown to specialists instead of the legal name. Leave empty to use the legal name." />
                <Field name="website" label="Website" type="url" required defaultValue={org.website ?? ""} />
                <Field name="billingEmail" label="Billing email" type="email" required defaultValue={org.billing_email} hint="Invoices and credit notes are sent here." />
                <TextArea name="billingAddress" label="Billing address" rows={3} maxLength={500} defaultValue={org.billing_address ?? ""} hint="Printed on invoices." />
                <Field name="vatNumber" label="VAT number" maxLength={40} defaultValue={org.vat_number ?? ""} hint="Optional. Printed on invoices if given." />
                <SubmitButton pendingLabel="Saving…">Save billing details</SubmitButton>
              </ActionForm>
            </Card>
          ) : (
            <Card>
              <DefinitionList
                items={[
                  { term: "Trading name", value: org.trading_name ?? "Same as the legal name" },
                  { term: "Website", value: org.website ?? "Not given" },
                  { term: "Billing email", value: org.billing_email },
                  ...(seesBilling
                    ? [
                        { term: "Billing address", value: org.billing_address ?? "Not given" },
                        { term: "VAT number", value: org.vat_number ?? "Not given" },
                      ]
                    : []),
                ]}
              />
              <p className="mt-3 text-sm text-muted-ink">Only the organisation&rsquo;s owner can change these details.</p>
            </Card>
          )}
        </section>
      </div>

      <section aria-labelledby="support" className="mt-10">
        <SectionHeading id="support">Support</SectionHeading>
        {can(org, "org.support") ? (
          <>
            <Notice tone="info" className="mb-4" action={<ButtonLink href={`/app/support/new?org=${org.id}`} size="sm">Contact support</ButtonLink>}>
              Questions about a booking, an invoice, a learner&rsquo;s authority or your account all go to the same team. A person replies.
            </Notice>
            {tickets.length === 0 ? (
              <EmptyState title="No support requests" mark="?">
                Requests raised for this organisation appear here so the whole team can follow them.
              </EmptyState>
            ) : (
              <ul className="space-y-2.5">
                {tickets.map((ticket) => (
                  <li key={ticket.id}>
                    <Link href={`/app/support/${ticket.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-4 no-underline hover:border-ink">
                      <div className="min-w-0">
                        <p className="font-bold">{ticket.subject}</p>
                        <p className="text-sm text-muted-ink">
                          {ticket.reference} · raised by {ticket.requester_name} · updated {date(ticket.updated_at)}
                        </p>
                      </div>
                      <StatusPill tone={TICKET_TONE[ticket.status] ?? "neutral"}>{words(ticket.status)}</StatusPill>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <Notice tone="info">
            Your role cannot raise support requests for the organisation. Ask the owner or a coordinator, or{" "}
            <Link className="link" href="/app/support/new">
              contact support about your own account
            </Link>
            .
          </Notice>
        )}
      </section>
    </>
  );
}
