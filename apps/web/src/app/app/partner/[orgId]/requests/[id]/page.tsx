import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { bookings, requests } from "@afterclass/server";
import { ButtonLink, Notice, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { can, getOrg, isApproved } from "@/features/partner/org";
import { ProposalComparison, RequestActions, RequestSummary, requestNextStep } from "@/features/request-views";
import { RequestStatus } from "@/features/status";
import { param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Learning request" };

export default async function PartnerRequestPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/requests/[id]">) {
  const actor = await requireMember();
  const route = await params;
  const org = await getOrg(route.orgId);
  const requestId = uuidOr404(route.id);
  const base = `/app/partner/${org.id}`;
  const query = await searchParams;
  const request = await loadOr404(() => requests.getRequest(actor, requestId));
  // A request that belongs to a different organisation (or to the member personally) is not found under this one.
  if (request.org_id !== org.id) notFound();

  const showProposals = ["open", "awarded", "closed"].includes(request.state);
  const [proposals, bookingId] = await Promise.all([
    showProposals ? requests.listProposalsForRequest(actor, requestId) : Promise.resolve([]),
    request.state === "awarded" || request.state === "closed" ? bookings.getBookingIdForRequest(actor, requestId) : Promise.resolve(null),
  ]);
  const step = requestNextStep(request);
  const canManage = can(org, "org.requests.manage") && isApproved(org);
  const canSelect = can(org, "org.proposals.select") && isApproved(org);

  return (
    <>
      <PageHeader
        back={{ href: `${base}/requests`, label: "Requests" }}
        eyebrow={request.learner_pseudonym ? `For learner ${request.learner_pseudonym}` : undefined}
        title={request.title}
        actions={<RequestStatus state={request.state} />}
      />

      {param(query.created) === "submitted" ? (
        <Notice tone="positive" title="Sent for review" className="mb-5">
          Thank you. A person on our team will check it before any specialist sees it.
        </Notice>
      ) : null}
      {param(query.created) === "draft" ? (
        <Notice tone="info" title="Saved as a draft" className="mb-5">
          Only your organisation can see it until it is sent for review.
        </Notice>
      ) : null}
      {param(query.updated) ? (
        <Notice tone="positive" title="Request updated" className="mb-5">
          Your changes are saved.
        </Notice>
      ) : null}

      <Notice tone={step.tone} title={step.title} className="mb-6" action={bookingId ? <ButtonLink href={`${base}/bookings/${bookingId}`} size="sm">Open booking</ButtonLink> : undefined}>
        {step.body}
      </Notice>

      {request.moderation_reason && ["clarification", "rejected"].includes(request.state) ? (
        <Notice tone={request.state === "rejected" ? "danger" : "warning"} title="Note from our review team" className="mb-6">
          <p className="whitespace-pre-line">{request.moderation_reason}</p>
          {request.state === "rejected" ? (
            <p className="mt-2 text-sm">
              If you think we misunderstood, you can{" "}
              <a className="link" href={`/app/support/new?category=safety&org=${org.id}&subject=${encodeURIComponent("Appeal: request not approved")}`}>
                ask us to look again
              </a>
              .
            </p>
          ) : null}
        </Notice>
      ) : null}

      {canManage ? (
        <div className="mb-8">
          <RequestActions request={request} editHref={`${base}/requests/${request.id}/edit`} />
        </div>
      ) : null}

      {showProposals ? (
        <section aria-labelledby="proposals" className="mb-10">
          <SectionHeading id="proposals">Proposals</SectionHeading>
          {!canSelect && request.state === "open" ? (
            <Notice tone="info" className="mb-4">
              Your role can read proposals. The owner or a coordinator chooses one for the organisation.
            </Notice>
          ) : null}
          <ProposalComparison proposals={canSelect ? proposals : proposals.map((proposal) => ({ ...proposal, selectable: false }))} request={request} messagesBase={`${base}/messages`} />
        </section>
      ) : null}

      <section aria-labelledby="details">
        <SectionHeading id="details">The request</SectionHeading>
        <RequestSummary request={request} />
      </section>
    </>
  );
}
