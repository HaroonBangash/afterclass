import type { Metadata } from "next";
import { moderation } from "@afterclass/server";
import { ReasonAction, StatePill } from "@/components/ops/ui";
import { EmptyState, PageHeader, StatusPill } from "@/components/ui/primitives";
import { dateTime, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { decideListingAction } from "../actions";

export const metadata: Metadata = { title: "Service listings" };

export default async function ListingQueuePage() {
  const actor = await requireStaff("listings.moderate");
  const listings = await moderation.listListingsForReview(actor);

  return (
    <>
      <PageHeader
        title="Service listings"
        lede="Every new or edited catalogue listing is reviewed before it is public. A listing describes teaching with clear outcomes; it cannot promise grades or offer completed work."
      />
      {listings.length === 0 ? (
        <EmptyState title="No listings are waiting" mark="✓">
          Listings appear here when a verified specialist creates or edits one.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {listings.map((listing) => {
            const flags = listing.screening?.flags ?? [];
            return (
              <li key={listing.id} className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">{listing.title}</h2>
                    <p className="mt-0.5 text-sm text-muted-ink">
                      {listing.talent_name} · {listing.subject} · {listing.format === "one_to_one" ? "One to one" : "Small group"} · {listing.session_minutes} min · {money(listing.price_minor)} · updated{" "}
                      {dateTime(listing.updated_at)}
                    </p>
                  </div>
                  {listing.screening ? <StatePill state={listing.screening.verdict} label={listing.screening.verdict === "clear" ? "Screening: no flags" : `Screening: ${flags.length} to review`} /> : null}
                </div>
                <p className="mt-4 whitespace-pre-line break-words">{listing.description}</p>
                <p className="mt-3 text-[0.9375rem]">
                  <span className="font-semibold">Intended outcomes:</span> {listing.outcomes}
                </p>
                {flags.length > 0 ? (
                  <ul className="mt-4 space-y-2">
                    {flags.map((flag) => (
                      <li key={flag.rule} className="rounded-md border border-[#6B5417] bg-warning-soft px-4 py-2.5 text-[0.9375rem]">
                        <StatusPill tone="warning">Review</StatusPill> <span className="font-semibold">Matched:</span> <q>{flag.excerpt}</q>
                        <span className="block text-muted-ink">{flag.guidance}</span>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div className="mt-5 flex flex-wrap gap-2.5 border-t border-line pt-4">
                  <ReasonAction label="Publish" title="Publish this listing" action={decideListingAction} hidden={{ id: listing.id, decision: "approve" }} variant="primary" />
                  <ReasonAction
                    label="Reject"
                    title="Reject this listing"
                    description="The specialist is told the reason and can edit and resubmit."
                    action={decideListingAction}
                    hidden={{ id: listing.id, decision: "reject" }}
                    variant="danger"
                  />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
