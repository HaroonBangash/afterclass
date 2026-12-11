import type { Metadata } from "next";
import Link from "next/link";
import { requests } from "@afterclass/server";
import { ReasonAction, StatePill, hrefWith, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { EmptyState, PageHeader, Pagination, StatusPill } from "@/components/ui/primitives";
import { dateTime, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { decideProposalAction } from "../actions";

export const metadata: Metadata = { title: "Proposal review" };

export default async function ProposalQueuePage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("proposals.moderate");
  const { page, limit, offset } = paging(await searchParams, 10);
  const { items, hasMore } = pageSlice(await requests.listProposalsForReview(actor, { limit, offset }), 10);

  return (
    <>
      <PageHeader
        title="Proposal review"
        lede="Proposals are checked before the buyer sees them. A proposal must describe teaching or coaching: never completed work, and never a promised grade."
      />
      {items.length === 0 ? (
        <EmptyState title="No proposals are waiting" mark="✓">
          New proposals appear here when a specialist submits one.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {items.map((proposal) => {
            const flags = proposal.screening?.flags ?? [];
            const own = proposal.talent_id === actor.accountId;
            return (
              <li key={proposal.id} className="card p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">
                      {proposal.talent_name} <span className="font-normal text-muted-ink">for</span>{" "}
                      <Link href={`/ops/requests/${proposal.request_id}`} className="link">
                        {proposal.request_title}
                      </Link>
                    </h2>
                    <p className="mt-0.5 text-sm text-muted-ink">
                      {proposal.subject} · {proposal.session_count} × {proposal.session_minutes} min · {money(proposal.base_minor, proposal.currency)} · submitted {dateTime(proposal.created_at)}
                    </p>
                  </div>
                  {proposal.screening ? (
                    <StatePill state={proposal.screening.verdict} label={proposal.screening.verdict === "clear" ? "Screening: no flags" : `Screening: ${flags.length} to review`} />
                  ) : null}
                </div>

                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <div className="rounded-md bg-grape-wash p-4">
                    <p className="eyebrow text-muted-ink">The request</p>
                    <p className="mt-2 whitespace-pre-line break-words text-[0.9375rem]">{proposal.request_goal}</p>
                    <p className="mt-2 text-sm text-muted-ink">Institution allows: {proposal.request_rules}</p>
                  </div>
                  <div>
                    <p className="eyebrow text-muted-ink">The proposal</p>
                    <p className="mt-2 whitespace-pre-line break-words text-[0.9375rem]">{proposal.learning_plan}</p>
                    <p className="mt-2 text-[0.9375rem]">
                      <span className="font-semibold">Scope:</span> {proposal.scope}
                    </p>
                    <p className="mt-1 text-sm text-muted-ink">Availability: {proposal.availability_note}</p>
                  </div>
                </div>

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
                  {own ? (
                    <p className="text-muted-ink">This is your own proposal. Another moderator has to review it.</p>
                  ) : (
                    <>
                      <ReasonAction
                        label="Approve"
                        title="Approve this proposal"
                        description="The buyer will be able to see and compare it."
                        action={decideProposalAction}
                        hidden={{ id: proposal.id, decision: "approve" }}
                        variant="primary"
                      />
                      <ReasonAction
                        label="Reject"
                        title="Reject this proposal"
                        description="The specialist is told the reason and can propose differently on future requests."
                        action={decideProposalAction}
                        hidden={{ id: proposal.id, decision: "reject" }}
                        variant="danger"
                      />
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/proposals", {}, { page: next })} />
    </>
  );
}
