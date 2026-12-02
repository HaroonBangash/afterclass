import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bookings, requests } from "@afterclass/server";
import { ButtonLink, Notice, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { ProposalComparison, RequestActions, RequestSummary, requestNextStep } from "@/features/request-views";
import { RequestStatus } from "@/features/status";
import { param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Learning request" };

export default async function StudentRequestPage({ params, searchParams }: PageProps<"/app/student/requests/[id]">) {
  const actor = await requireMember();
  const requestId = uuidOr404((await params).id);
  const query = await searchParams;
  const request = await loadOr404(() => requests.getRequest(actor, requestId));
  // A partner request opened through the student URL belongs in its own workspace.
  if (request.org_id) redirect(`/app/partner/${request.org_id}/requests/${request.id}`);
  const showProposals = ["open", "awarded", "closed"].includes(request.state);
  const [proposals, bookingId] = await Promise.all([
    showProposals ? requests.listProposalsForRequest(actor, requestId) : Promise.resolve([]),
    request.state === "awarded" || request.state === "closed" ? bookings.getBookingIdForRequest(actor, requestId) : Promise.resolve(null),
  ]);
  const step = requestNextStep(request);

  return (
    <>
      <PageHeader back={{ href: "/app/student/requests", label: "My requests" }} title={request.title} actions={<RequestStatus state={request.state} />} />

      {param(query.created) === "submitted" ? (
        <Notice tone="positive" title="Sent for review" className="mb-5">
          Thank you. A person on our team will check it before any specialist sees it.
        </Notice>
      ) : null}
      {param(query.created) === "draft" ? (
        <Notice tone="info" title="Saved as a draft" className="mb-5">
          Only you can see it until you send it for review.
        </Notice>
      ) : null}

      <Notice tone={step.tone} title={step.title} className="mb-6" action={bookingId ? <ButtonLink href={`/app/student/bookings/${bookingId}`} size="sm">Open booking</ButtonLink> : undefined}>
        {step.body}
      </Notice>

      {request.moderation_reason && ["clarification", "rejected"].includes(request.state) ? (
        <Notice tone={request.state === "rejected" ? "danger" : "warning"} title="Note from our review team" className="mb-6">
          <p className="whitespace-pre-line">{request.moderation_reason}</p>
          {request.state === "rejected" ? (
            <p className="mt-2 text-sm">
              If you think we misunderstood, you can{" "}
              <a className="link" href={`/app/support/new?category=safety&subject=${encodeURIComponent("Appeal: request not approved")}`}>
                ask us to look again
              </a>
              .
            </p>
          ) : null}
        </Notice>
      ) : null}

      <div className="mb-8">
        <RequestActions request={request} editHref={`/app/student/requests/${request.id}/edit`} />
      </div>

      {showProposals ? (
        <section aria-labelledby="proposals" className="mb-10">
          <SectionHeading id="proposals">Proposals</SectionHeading>
          <ProposalComparison proposals={proposals} request={request} messagesBase="/app/student/messages" />
        </section>
      ) : null}

      <section aria-labelledby="details">
        <SectionHeading id="details">Your request</SectionHeading>
        <RequestSummary request={request} />
      </section>
    </>
  );
}
