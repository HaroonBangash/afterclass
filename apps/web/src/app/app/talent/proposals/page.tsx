import type { Metadata } from "next";
import Link from "next/link";
import { bookings, requests } from "@afterclass/server";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { ButtonLink, EmptyState, Notice, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { openProposalConversationAction, withdrawProposalAction } from "@/features/actions";
import { ProposalStatus } from "@/features/status";
import { TalentStatusBanner, ensureTalentProfile } from "@/features/talent/gate";
import { date, money } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "My proposals" };

type Proposal = requests.ProposalView;

const GROUPS: Array<{ key: string; title: string; help: string; match: (p: Proposal) => boolean }> = [
  { key: "selected", title: "Selected", help: "The buyer chose these. Continue from the booking.", match: (p) => p.state === "selected" },
  { key: "review", title: "In review", help: "Waiting for a person on our team to check them. Nothing for you to do.", match: (p) => p.state === "submitted" && p.moderation_state === "pending" },
  { key: "open", title: "With the buyer", help: "The buyer can choose, ask a question or pick another proposal. Their move.", match: (p) => p.state === "submitted" && p.moderation_state === "approved" && !p.expired },
  { key: "closed", title: "Closed", help: "Not selected, expired, withdrawn or not approved.", match: () => true },
];

export default async function TalentProposalsPage() {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const proposals = await requests.listMyProposals(actor, { limit: 100 });
  const bookingIds = new Map<string, string | null>(
    await Promise.all(
      proposals.filter((p) => p.state === "selected").map(async (p) => [p.id, await bookings.getBookingIdForRequest(actor, p.request_id)] as [string, string | null]),
    ),
  );

  const remaining = [...proposals];
  const grouped = GROUPS.map((group) => {
    const items = remaining.filter(group.match);
    for (const item of items) remaining.splice(remaining.indexOf(item), 1);
    return { ...group, items };
  });

  return (
    <>
      <PageHeader
        title="My proposals"
        lede="Every proposal you have sent, where it stands and whose move it is."
        actions={status === "approved" ? <ButtonLink href="/app/talent/opportunities">Find opportunities</ButtonLink> : undefined}
      />
      <TalentStatusBanner status={status} className="mb-6" />

      {proposals.length === 0 ? (
        <EmptyState title="No proposals yet" action={status === "approved" ? <ButtonLink href="/app/talent/opportunities">Browse opportunities</ButtonLink> : undefined}>
          {status === "approved"
            ? "When a learning request matches your verified skills, send a proposal explaining how you would teach it. Sending proposals is free."
            : "You can send proposals once your profile has been verified."}
        </EmptyState>
      ) : (
        <div className="space-y-10">
          {grouped
            .filter((group) => group.items.length > 0)
            .map((group) => (
              <section key={group.key} aria-labelledby={`group-${group.key}`}>
                <SectionHeading id={`group-${group.key}`}>
                  {group.title} <span className="font-sans text-base font-semibold text-muted-ink">({group.items.length})</span>
                </SectionHeading>
                <p className="-mt-2 mb-3 text-sm text-muted-ink">{group.help}</p>
                <ul className="space-y-3">
                  {group.items.map((proposal) => {
                    const bookingId = bookingIds.get(proposal.id);
                    const canMessage = proposal.moderation_state === "approved" && ["submitted", "selected"].includes(proposal.state);
                    return (
                      <li key={proposal.id} className="card p-4 sm:p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="text-lg font-bold">
                              <Link href={`/app/talent/opportunities/${proposal.request_id}`} className="underline-offset-4 hover:underline">
                                {proposal.request_title}
                              </Link>
                            </h3>
                            <p className="mt-0.5 text-sm text-muted-ink">
                              {proposal.subject} · {proposal.session_count} × {proposal.session_minutes} minutes · sent {date(proposal.created_at)} · valid until {date(proposal.expires_at)}
                            </p>
                          </div>
                          <div className="flex shrink-0 flex-col items-end gap-1.5">
                            <ProposalStatus state={proposal.state} moderation={proposal.moderation_state} expired={proposal.expired} />
                            <span className="font-display font-bold">{money(proposal.base_minor)}</span>
                          </div>
                        </div>
                        {proposal.state === "rejected" && proposal.moderation_reason ? (
                          <Notice tone="danger" title="Why it was not approved" className="mt-3">
                            <p className="whitespace-pre-line">{proposal.moderation_reason}</p>
                          </Notice>
                        ) : null}
                        {bookingId || canMessage || proposal.state === "submitted" ? (
                          <div className="mt-3 flex flex-wrap items-center gap-2.5">
                            {bookingId ? (
                              <ButtonLink href={`/app/talent/bookings/${bookingId}`} size="sm">
                                Open booking
                              </ButtonLink>
                            ) : null}
                            {canMessage ? (
                              <form action={openProposalConversationAction}>
                                <input type="hidden" name="proposalId" value={proposal.id} />
                                <input type="hidden" name="returnTo" value="/app/talent/messages" />
                                <button type="submit" className="btn btn-secondary btn-sm">
                                  Conversation
                                </button>
                              </form>
                            ) : null}
                            {proposal.state === "submitted" ? (
                              <ActionForm action={withdrawProposalAction} hideSummary={false}>
                                <input type="hidden" name="proposalId" value={proposal.id} />
                                <SubmitButton variant="quiet" size="sm" pendingLabel="Withdrawing…">
                                  Withdraw
                                </SubmitButton>
                              </ActionForm>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
        </div>
      )}
    </>
  );
}
