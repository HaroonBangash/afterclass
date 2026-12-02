import type { Metadata } from "next";
import { organisations, talent } from "@afterclass/server";
import { ButtonLink, Notice, PageHeader } from "@/components/ui/primitives";
import { createRequestAction } from "@/features/actions";
import { NotForYourRole, can, getOrg, isApproved } from "@/features/partner/org";
import { RequestForm, type RequestFormProps } from "@/features/request-form";
import { isUuid, param } from "@/lib/format";
import { tryLoad } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "New request" };

export default async function NewPartnerRequestPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/requests/new">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  const header = <PageHeader back={{ href: `${base}/requests`, label: "Requests" }} title="New learning request" lede="Describe what your learner wants to understand. Posting is free." />;

  if (!can(org, "org.requests.manage")) {
    return (
      <>
        {header}
        <NotForYourRole org={org} what="Posting requests" who="The owner and coordinators post requests for the organisation." />
      </>
    );
  }
  if (!isApproved(org)) {
    return (
      <>
        {header}
        <Notice tone="info" title="Available once your organisation is verified">
          An organisation cannot post requests or pay until our team has verified it. The status is shown at the top of this page.
        </Notice>
      </>
    );
  }

  const query = await searchParams;
  const learners = (await organisations.listLearnerRefs(actor, org.id)).filter((learner) => learner.usable);
  if (learners.length === 0) {
    return (
      <>
        {header}
        <Notice tone="warning" title="Record a learner's authority first" action={<ButtonLink href={`${base}/learners`} size="sm">Go to learner references</ButtonLink>}>
          Every partner request is for one authorised adult learner. Create a learner reference, then come back to post the request.
        </Notice>
      </>
    );
  }

  const expertId = param(query.expert);
  const learnerId = param(query.learner);
  let direct: RequestFormProps["direct"];
  if (isUuid(expertId)) {
    const expert = await tryLoad(() => talent.getPublicTalent(expertId));
    if (expert && expert.account_id !== actor.accountId) direct = { talentId: expert.account_id, talentName: expert.display_name };
  }

  return (
    <>
      {header}
      {expertId && !direct ? (
        <Notice tone="warning" className="mb-6">
          That specialist is not available any more. You can still post an open request and compare proposals.
        </Notice>
      ) : null}
      <Notice tone="info" className="mb-6">
        Partner requests follow the same rules as student requests: teaching, coaching and permitted feedback only. Assessed work completed for a learner is never available,
        through a partner or otherwise.
      </Notice>
      <RequestForm
        action={createRequestAction}
        defaultTimezone={actor.timezone}
        direct={direct}
        org={{ id: org.id, learners: learners.map((learner) => ({ id: learner.id, pseudonym: learner.pseudonym, label: learner.label })) }}
        values={isUuid(learnerId) && learners.some((learner) => learner.id === learnerId) ? { learnerRefId: learnerId } : undefined}
      />
    </>
  );
}
