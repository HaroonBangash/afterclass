import type { Metadata } from "next";
import { PERMITTED_SUPPORT, PROHIBITED_SUPPORT, STUDY_LEVELS, calculateFees } from "@afterclass/core";
import { bookings, fees, requests } from "@afterclass/server";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, DefinitionList, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { openProposalConversationAction, withdrawProposalAction } from "@/features/actions";
import { ProposalStatus, TalentFeeBreakdown } from "@/features/status";
import { submitProposalAction } from "@/features/talent/actions";
import { EarningsPreview, WordingCheck } from "@/features/talent/form-parts";
import { AvailableOnceVerified, ensureTalentProfile } from "@/features/talent/gate";
import { date, money, param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Opportunity" };

const levelLabel = (value: string) => STUDY_LEVELS.find((level) => level.value === value)?.label ?? value;

export default async function OpportunityPage({ params, searchParams }: PageProps<"/app/talent/opportunities/[id]">) {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const requestId = uuidOr404((await params).id);
  if (status !== "approved") {
    return (
      <>
        <PageHeader back={{ href: "/app/talent/opportunities", label: "Opportunities" }} title="Opportunity" />
        <AvailableOnceVerified status={status} feature="Opportunities" />
      </>
    );
  }
  const query = await searchParams;
  const opportunity = await loadOr404(() => requests.getOpportunity(actor, requestId));
  const buyerType = opportunity.buyer_type;
  const [rates, myProposal, bookingId] = await Promise.all([
    fees.currentFeeRates(buyerType),
    opportunity.my_proposal_id ? requests.getProposal(actor, opportunity.my_proposal_id) : Promise.resolve(null),
    opportunity.my_proposal_state === "selected" ? bookings.getBookingIdForRequest(actor, requestId) : Promise.resolve(null),
  ]);
  const buyerLabel = buyerType === "partner" ? "Partner organisation" : "Student";
  const sent = param(query.sent);

  return (
    <>
      <PageHeader
        back={{ href: "/app/talent/opportunities", label: "Opportunities" }}
        eyebrow={`${opportunity.subject} · ${buyerLabel}`}
        title={opportunity.title}
        actions={opportunity.direct ? <StatusPill tone="positive">Asked for you</StatusPill> : undefined}
      />

      {sent === "pending" ? (
        <Notice tone="positive" title="Proposal sent for review" className="mb-5">
          A person on our team checks every proposal before the buyer sees it. We will notify you. You do not need to do anything else.
        </Notice>
      ) : null}
      {sent === "approved" ? (
        <Notice tone="positive" title="Proposal sent to the buyer" className="mb-5">
          The buyer can now compare it with any others. We will notify you if they choose it or ask a question.
        </Notice>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-8">
          <section aria-labelledby="request">
            <SectionHeading id="request">What the learner wants</SectionHeading>
            <Card>
              <DefinitionList
                items={[
                  { term: "From", value: `${buyerLabel}. We do not share who the buyer or learner is before a booking.` },
                  { term: "Subject", value: `${opportunity.subject} (${opportunity.category})` },
                  { term: "Level", value: levelLabel(opportunity.level) },
                  { term: "Learning goal", value: opportunity.learning_goal },
                  { term: "What their course allows", value: opportunity.institutional_rules },
                  { term: "Preferred times", value: `${opportunity.preferred_times} (${opportunity.timezone})` },
                  { term: "Sessions", value: String(opportunity.session_count) },
                  { term: "Their budget", value: `${money(opportunity.budget_minor)} — a guide; you propose your own price` },
                  ...(opportunity.expires_at ? [{ term: "Open until", value: date(opportunity.expires_at) }] : []),
                  { term: "Proposals so far", value: opportunity.competing_proposals === 0 ? "None yet" : String(opportunity.competing_proposals) },
                ]}
              />
            </Card>
          </section>

          {myProposal ? (
            <section aria-labelledby="mine">
              <SectionHeading id="mine" action={<ProposalStatus state={myProposal.state} moderation={myProposal.moderation_state} expired={myProposal.expired} />}>
                Your proposal
              </SectionHeading>
              {myProposal.state === "submitted" && myProposal.moderation_state === "pending" ? (
                <Notice tone="info" title="With our review team" className="mb-3">
                  The buyer will see it once a person on our team has checked it. Nothing for you to do.
                </Notice>
              ) : null}
              {myProposal.state === "submitted" && myProposal.moderation_state === "approved" && !myProposal.expired ? (
                <Notice tone="positive" title="With the buyer" className="mb-3">
                  It is the buyer&rsquo;s move: they can choose it, ask you a question or choose another proposal.
                </Notice>
              ) : null}
              {myProposal.state === "selected" ? (
                <Notice
                  tone="positive"
                  title="The buyer chose your proposal"
                  className="mb-3"
                  action={bookingId ? <ButtonLink href={`/app/talent/bookings/${bookingId}`} size="sm">Open booking</ButtonLink> : undefined}
                >
                  The booking is confirmed once their payment goes through.
                </Notice>
              ) : null}
              {myProposal.state === "rejected" && myProposal.moderation_reason ? (
                <Notice tone="danger" title="Not approved by our review team" className="mb-3">
                  <p className="whitespace-pre-line">{myProposal.moderation_reason}</p>
                </Notice>
              ) : null}
              <Card>
                <DefinitionList
                  items={[
                    { term: "Teaching approach", value: myProposal.learning_plan },
                    { term: "Included", value: myProposal.scope },
                    { term: "Sessions", value: `${myProposal.session_count} × ${myProposal.session_minutes} minutes` },
                    { term: "Availability", value: myProposal.availability_note },
                    { term: "Valid until", value: date(myProposal.expires_at) },
                  ]}
                />
                <div className="mt-4 max-w-sm">
                  <TalentFeeBreakdown
                    baseMinor={myProposal.base_minor}
                    talentFeeMinor={calculateFees(myProposal.base_minor, rates).talentFeeMinor}
                    netMinor={calculateFees(myProposal.base_minor, rates).talentNetMinor}
                    rateBps={rates.talentFeeBps}
                  />
                  <p className="mt-1.5 text-sm text-muted-ink">At today&rsquo;s commission rate. The rate is fixed when a buyer chooses your proposal.</p>
                </div>
                <div className="mt-5 flex flex-wrap items-center gap-2.5">
                  {myProposal.moderation_state === "approved" && ["submitted", "selected"].includes(myProposal.state) ? (
                    <form action={openProposalConversationAction}>
                      <input type="hidden" name="proposalId" value={myProposal.id} />
                      <input type="hidden" name="returnTo" value="/app/talent/messages" />
                      <button type="submit" className="btn btn-secondary">
                        Message the buyer
                      </button>
                    </form>
                  ) : null}
                  {myProposal.state === "submitted" ? (
                    <ActionForm action={withdrawProposalAction} hideSummary={false}>
                      <input type="hidden" name="proposalId" value={myProposal.id} />
                      <SubmitButton variant="danger" pendingLabel="Withdrawing…">
                        Withdraw proposal
                      </SubmitButton>
                    </ActionForm>
                  ) : null}
                </div>
              </Card>
            </section>
          ) : (
            <section aria-labelledby="propose">
              <SectionHeading id="propose">Send a proposal</SectionHeading>
              <Card>
                <ActionForm action={submitProposalAction} className="space-y-5">
                  <input type="hidden" name="requestId" value={opportunity.id} />
                  <TextArea
                    name="learningPlan"
                    label="How you would teach this"
                    required
                    rows={5}
                    maxLength={3000}
                    hint="At least 60 characters. Your approach, what the learner will do themselves, and what they should be able to do afterwards."
                  />
                  <TextArea name="scope" label="What is included" required rows={3} maxLength={1500} hint="For example the session itself and a short recap of concepts. Never work for the learner to submit." />
                  <WordingCheck fields={["learningPlan", "scope", "availabilityNote"]} context="proposal" />
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field name="sessionCount" label="Number of sessions" type="number" min={1} max={20} required defaultValue={opportunity.session_count} />
                    <Select
                      name="sessionMinutes"
                      label="Length of each session"
                      required
                      defaultValue="60"
                      options={[30, 45, 60, 90, 120, 180].map((value) => ({ value: String(value), label: `${value} minutes` }))}
                    />
                  </div>
                  <Field name="availabilityNote" label="When you could do it" required maxLength={300} placeholder="e.g. Tuesday or Thursday 18:30 UK time" hint={`The learner prefers: ${opportunity.preferred_times}`} />
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field name="price" label="Your price for all of this" required prefix="£" inputMode="decimal" defaultValue={(opportunity.budget_minor / 100).toFixed(2)} hint="For everything in this proposal, before the buyer's service fee." />
                    <Select
                      name="expiresInDays"
                      label="Offer valid for"
                      required
                      defaultValue="7"
                      options={[3, 7, 14, 30].map((value) => ({ value: String(value), label: `${value} days` }))}
                    />
                  </div>
                  <EarningsPreview rates={rates} buyerLabel={buyerType === "partner" ? "The organisation" : "The student"} />
                  <SubmitButton pendingLabel="Sending…">Send proposal</SubmitButton>
                  <p className="text-sm text-muted-ink">
                    A person on our team reviews each proposal before the buyer sees it. Proposals that offer to complete assessed work or promise grades are blocked.
                  </p>
                </ActionForm>
              </Card>
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <div className="rounded-lg border-[1.5px] border-ink bg-lime-soft p-4">
            <h2 className="font-display font-bold">You can offer</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {PERMITTED_SUPPORT.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="font-bold text-success-ink">
                    ✓
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-lg border-[1.5px] border-ink bg-peach-soft p-4">
            <h2 className="font-display font-bold">Never offer</h2>
            <ul className="mt-2 space-y-1.5 text-sm">
              {PROHIBITED_SUPPORT.map((item) => (
                <li key={item} className="flex gap-2">
                  <span aria-hidden className="font-bold text-danger-ink">
                    ✕
                  </span>
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </>
  );
}
