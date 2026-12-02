import type { Metadata } from "next";
import { talent } from "@afterclass/server";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { createRequestAction } from "@/features/actions";
import { RequestForm, type RequestFormProps } from "@/features/request-form";
import { isUuid, param } from "@/lib/format";
import { tryLoad } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "New learning request" };

export default async function NewStudentRequestPage({ searchParams }: PageProps<"/app/student/requests/new">) {
  const actor = await requireMember();
  const query = await searchParams;
  const expertId = param(query.expert);
  const listingId = param(query.listing);

  let direct: RequestFormProps["direct"];
  let prefill: RequestFormProps["values"];
  if (isUuid(listingId)) {
    const listing = await tryLoad(() => talent.getPublicListing(listingId));
    if (listing) {
      direct = { talentId: listing.talent_id, listingId: listing.id, talentName: listing.talent_name, subjectSlug: listing.subject_slug, lockSubject: true };
      prefill = { title: listing.title, budget: (listing.price_minor / 100).toFixed(2) };
    }
  } else if (isUuid(expertId)) {
    const expert = await tryLoad(() => talent.getPublicTalent(expertId));
    if (expert && expert.account_id !== actor.accountId) direct = { talentId: expert.account_id, talentName: expert.display_name };
  }

  return (
    <>
      <PageHeader
        back={{ href: "/app/student/requests", label: "My requests" }}
        title="What would you like to learn?"
        lede="Describe it in your own words. There are no wrong answers here, and posting is free."
      />
      {(expertId || listingId) && !direct ? (
        <Notice tone="warning" className="mb-6">
          That specialist or service is not available any more. You can still post an open request and compare proposals.
        </Notice>
      ) : null}
      <RequestForm action={createRequestAction} defaultTimezone={actor.timezone} direct={direct} values={prefill} />
    </>
  );
}
