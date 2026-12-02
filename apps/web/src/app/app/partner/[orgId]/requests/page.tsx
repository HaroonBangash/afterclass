import type { Metadata } from "next";
import { requests } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui/primitives";
import { NotForYourRole, can, getOrg, isApproved } from "@/features/partner/org";
import { RequestList } from "@/features/request-views";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Requests" };

const TABS: Record<string, string[]> = {
  active: ["draft", "submitted", "in_review", "clarification", "open", "awarded"],
  closed: ["closed", "rejected", "expired", "cancelled"],
};

export default async function PartnerRequestsPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/requests">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}/requests`;
  if (!can(org, "org.requests.view")) {
    return (
      <>
        <PageHeader title="Requests" />
        <NotForYourRole org={org} what="Learning requests" who="Requests describe learners' needs, so they are limited to the owner, coordinators and viewers." />
      </>
    );
  }
  const tab = param((await searchParams).tab) === "closed" ? "closed" : "active";
  const items = await requests.listMyRequests(actor, { orgId: org.id, states: TABS[tab] }, { limit: 50 });
  const canCreate = isApproved(org) && can(org, "org.requests.manage");
  return (
    <>
      <PageHeader
        title="Requests"
        lede="Learning requests your organisation has posted for its authorised learners. Each one is reviewed by our team, exactly as a student's would be."
        actions={canCreate ? <ButtonLink href={`${base}/new`}>New request</ButtonLink> : undefined}
      />
      <TabLinks
        label="Request filters"
        current={tab}
        tabs={[
          { key: "active", label: "Active", href: base },
          { key: "closed", label: "Closed", href: `${base}?tab=closed` },
        ]}
      />
      <RequestList
        items={items}
        basePath={base}
        empty={
          tab === "active" ? (
            <EmptyState title="Nothing in progress" action={canCreate ? <ButtonLink href={`${base}/new`}>Post a learning request</ButtonLink> : undefined}>
              {canCreate
                ? "Describe what one of your learners wants to understand. Verified specialists send proposals for you to compare."
                : isApproved(org)
                  ? "Your role can view requests but not post them."
                  : "Requests can be posted once the organisation has been verified."}
            </EmptyState>
          ) : (
            <EmptyState title="No closed requests" mark="○">
              Completed, expired and cancelled requests are kept here.
            </EmptyState>
          )
        }
      />
    </>
  );
}
