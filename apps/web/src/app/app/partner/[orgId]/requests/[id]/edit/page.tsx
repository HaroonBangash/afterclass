import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { organisations, requests } from "@afterclass/server";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { updateRequestAction } from "@/features/actions";
import { can, getOrg, isApproved } from "@/features/partner/org";
import { RequestForm } from "@/features/request-form";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Edit request" };

export default async function EditPartnerRequestPage({ params }: PageProps<"/app/partner/[orgId]/requests/[id]/edit">) {
  const actor = await requireMember();
  const route = await params;
  const org = await getOrg(route.orgId);
  const requestId = uuidOr404(route.id);
  const detail = `/app/partner/${org.id}/requests/${requestId}`;
  const request = await loadOr404(() => requests.getRequest(actor, requestId));
  if (request.org_id !== org.id) notFound();
  if (!can(org, "org.requests.manage") || !isApproved(org) || !["draft", "clarification", "open"].includes(request.state)) redirect(detail);
  const learners = (await organisations.listLearnerRefs(actor, org.id)).filter((learner) => learner.usable || learner.id === request.learner_ref_id);

  return (
    <>
      <PageHeader back={{ href: detail, label: "Back to request" }} title="Edit request" />
      {request.state === "open" ? (
        <Notice tone="warning" title="Editing an open request" className="mb-6">
          Saving sends the request back to review and closes the proposals received so far, so that every proposal matches what you are asking for.
        </Notice>
      ) : null}
      {request.state === "clarification" && request.moderation_reason ? (
        <Notice tone="warning" title="What we asked" className="mb-6">
          <p className="whitespace-pre-line">{request.moderation_reason}</p>
        </Notice>
      ) : null}
      <RequestForm
        action={updateRequestAction}
        editing
        defaultTimezone={actor.timezone}
        org={{ id: org.id, learners: learners.map((learner) => ({ id: learner.id, pseudonym: learner.pseudonym, label: learner.label })) }}
        values={{
          requestId: request.id,
          subjectSlug: request.subject_slug,
          title: request.title,
          learningGoal: request.learning_goal,
          level: request.level,
          institutionalRules: request.institutional_rules,
          preferredTimes: request.preferred_times,
          timezone: request.timezone,
          budget: (request.budget_minor / 100).toFixed(2),
          sessionCount: request.session_count,
          learnerRefId: request.learner_ref_id ?? undefined,
        }}
      />
    </>
  );
}
