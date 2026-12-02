import type { Metadata } from "next";
import { requests } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, TabLinks } from "@/components/ui/primitives";
import { RequestList } from "@/features/request-views";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "My requests" };

const TABS: Record<string, string[] | undefined> = {
  active: ["draft", "submitted", "in_review", "clarification", "open", "awarded"],
  closed: ["closed", "rejected", "expired", "cancelled"],
};

export default async function StudentRequestsPage({ searchParams }: PageProps<"/app/student/requests">) {
  const actor = await requireMember();
  const tab = param((await searchParams).tab) === "closed" ? "closed" : "active";
  const items = await requests.listMyRequests(actor, { states: TABS[tab] }, { limit: 50 });
  return (
    <>
      <PageHeader
        title="My learning requests"
        lede="Track each request from review to proposals to booking."
        actions={<ButtonLink href="/app/student/requests/new">New request</ButtonLink>}
      />
      <TabLinks
        label="Request filters"
        current={tab}
        tabs={[
          { key: "active", label: "Active", href: "/app/student/requests" },
          { key: "closed", label: "Closed", href: "/app/student/requests?tab=closed" },
        ]}
      />
      <RequestList
        items={items}
        basePath="/app/student/requests"
        empty={
          tab === "active" ? (
            <EmptyState title="Nothing in progress" action={<ButtonLink href="/app/student/requests/new">Post a learning request</ButtonLink>}>
              Tell us what you would like to understand better. A person reviews it, then verified specialists send you proposals to compare.
            </EmptyState>
          ) : (
            <EmptyState title="No closed requests" mark="○">
              Completed, expired and cancelled requests will be kept here.
            </EmptyState>
          )
        }
      />
    </>
  );
}
