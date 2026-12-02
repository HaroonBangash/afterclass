/**
 * Request and proposal views shared by the student and partner workspaces.
 */
import Link from "next/link";
import { STUDY_LEVELS } from "@afterclass/core";
import type { requests } from "@afterclass/server";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog";
import { Avatar, ButtonLink, Card, DefinitionList, EmptyState, Notice, StatusPill } from "@/components/ui/primitives";
import { date, money, pluralise } from "@/lib/format";
import { cancelRequestAction, openProposalConversationAction, selectProposalAction, submitRequestAction } from "./actions";
import { BuyerFeeBreakdown, ProposalStatus, RequestStatus } from "./status";

type RequestView = requests.RequestView;
type ComparableProposal = requests.ComparableProposal;

const levelLabel = (value: string) => STUDY_LEVELS.find((level) => level.value === value)?.label ?? value;

/** What happens next, and who is responsible for it (UX-001 §03 interaction principle). */
export function requestNextStep(request: RequestView): { tone: "info" | "positive" | "warning" | "danger" | "neutral"; title: string; body: string } {
  switch (request.state) {
    case "draft":
      return { tone: "neutral", title: "This is a draft", body: "Only you can see it. Send it for review when you are ready." };
    case "submitted":
    case "in_review":
      return { tone: "info", title: "With our review team", body: "A person checks every request before specialists see it. You do not need to do anything; we will notify you." };
    case "clarification":
      return { tone: "warning", title: "We need a little more detail", body: "Read the note below, edit your request and send it again." };
    case "open":
      return request.proposal_count > 0
        ? { tone: "positive", title: `${pluralise(request.proposal_count, "proposal")} to compare`, body: "Compare the approach, schedule and full price below, then choose the one that suits you. Nothing is charged until you pay." }
        : { tone: "positive", title: "Open for proposals", body: "Verified specialists with matching skills have been told. Proposals appear here once our team has checked them." };
    case "awarded":
      return { tone: "positive", title: "Expert selected", body: "Continue from the booking to pay and agree a session time." };
    case "rejected":
      return { tone: "danger", title: "We could not approve this request", body: "Read the reason below. You are welcome to post a new request describing what you want to learn." };
    case "expired":
      return { tone: "neutral", title: "This request expired", body: "No expert was selected in time. You can post it again whenever you like." };
    case "cancelled":
      return { tone: "neutral", title: "You cancelled this request", body: "Nothing further will happen with it." };
    default:
      return { tone: "neutral", title: "Closed", body: "This request is complete." };
  }
}

export function RequestList({ items, basePath, empty }: { items: RequestView[]; basePath: string; empty: React.ReactNode }) {
  if (items.length === 0) return <>{empty}</>;
  return (
    <ul className="space-y-3">
      {items.map((request) => (
        <li key={request.id}>
          <Link href={`${basePath}/${request.id}`} className="card block p-4 no-underline transition-colors hover:border-ink sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-lg font-bold">{request.title}</h3>
                <p className="mt-0.5 text-sm text-muted-ink">
                  {request.subject} · budget {money(request.budget_minor)}
                  {request.learner_pseudonym ? ` · learner ${request.learner_pseudonym}` : ""}
                  {request.direct_talent_name ? ` · direct to ${request.direct_talent_name}` : ""} · created {date(request.created_at)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {request.state === "open" && request.proposal_count > 0 ? <StatusPill tone="positive">{pluralise(request.proposal_count, "proposal")}</StatusPill> : null}
                <RequestStatus state={request.state} />
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function RequestSummary({ request }: { request: RequestView }) {
  return (
    <Card>
      <DefinitionList
        items={[
          { term: "Subject", value: `${request.subject} (${request.category})` },
          { term: "Level", value: levelLabel(request.level) },
          ...(request.learner_pseudonym ? [{ term: "Learner reference", value: request.learner_pseudonym }] : []),
          ...(request.direct_talent_name ? [{ term: "Direct request to", value: request.direct_talent_name }] : []),
          { term: "What you want to learn", value: request.learning_goal },
          { term: "What your course allows", value: request.institutional_rules },
          { term: "Preferred times", value: `${request.preferred_times} (${request.timezone})` },
          { term: "Sessions", value: String(request.session_count) },
          { term: "Budget", value: money(request.budget_minor) },
          ...(request.expires_at && request.state === "open" ? [{ term: "Open until", value: date(request.expires_at) }] : []),
        ]}
      />
    </Card>
  );
}

export function RequestActions({ request, editHref }: { request: RequestView; editHref: string }) {
  const editable = ["draft", "clarification", "open"].includes(request.state);
  const cancellable = ["draft", "submitted", "in_review", "clarification", "open"].includes(request.state);
  if (!editable && !cancellable) return null;
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {request.state === "draft" ? (
        <ActionForm action={submitRequestAction} hideSummary>
          <input type="hidden" name="requestId" value={request.id} />
          <SubmitButton pendingLabel="Sending…">Send for review</SubmitButton>
        </ActionForm>
      ) : null}
      {editable ? (
        <ButtonLink href={editHref} variant="secondary">
          {request.state === "open" ? "Edit (returns to review)" : "Edit request"}
        </ButtonLink>
      ) : null}
      {cancellable ? (
        <DialogButton label="Cancel request" title="Cancel this request?" variant="danger">
          <ActionForm action={cancelRequestAction} className="space-y-4">
            <input type="hidden" name="requestId" value={request.id} />
            <p className="text-muted-ink">Any proposals you have received will be closed. This cannot be undone, but you can post a new request at any time.</p>
            <TextArea name="reason" label="Reason" required rows={3} hint="Helps us improve. Specialists are told only that the request was cancelled." />
            <SubmitButton variant="danger" pendingLabel="Cancelling…">
              Cancel request
            </SubmitButton>
          </ActionForm>
        </DialogButton>
      ) : null}
    </div>
  );
}

/** Proposal comparison: comparable details side by side, the full price for each, one clear choice (STU-03, MKT-05). */
export function ProposalComparison({ proposals, request, messagesBase }: { proposals: ComparableProposal[]; request: RequestView; messagesBase: string }) {
  const open = proposals.filter((p) => p.state === "submitted" || p.state === "selected");
  if (open.length === 0) {
    return (
      <EmptyState title="No proposals yet" mark="…">
        Specialists with matching verified skills have been notified. Each proposal is checked by our team before it appears here.
      </EmptyState>
    );
  }
  return (
    <div className="space-y-4">
      {open.length > 1 ? (
        <Notice tone="info">
          Compare how each specialist would teach you, when they are free and the full price. Take your time, and message a specialist if you want to clarify anything first.
        </Notice>
      ) : null}
      <ul className="grid gap-4 xl:grid-cols-2">
        {open.map((proposal) => (
          <li key={proposal.id} className="card-ink flex flex-col p-5">
            <div className="flex items-start gap-3">
              <Avatar name={proposal.talent_name} hue={proposal.talent_avatar_hue} />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/experts/${proposal.talent_id}`} className="font-display text-lg font-bold underline-offset-4 hover:underline">
                    {proposal.talent_name}
                  </Link>
                  <StatusPill tone="positive">Verified</StatusPill>
                  {proposal.state === "selected" ? <ProposalStatus state="selected" /> : null}
                </div>
                <p className="text-sm text-muted-ink">{proposal.talent_headline}</p>
                <p className="mt-1 text-sm">
                  {proposal.talent_rating_count > 0 ? (
                    <>
                      <span aria-hidden>★</span> {proposal.talent_rating_avg} from {pluralise(proposal.talent_rating_count, "review")}
                    </>
                  ) : (
                    "New on AfterClass — no reviews yet"
                  )}
                  {proposal.talent_completed > 0 ? ` · ${pluralise(proposal.talent_completed, "completed session")}` : ""}
                </p>
              </div>
            </div>

            <dl className="mt-4 space-y-3 text-[0.9375rem]">
              <div>
                <dt className="text-sm font-bold text-muted-ink">How they would teach you</dt>
                <dd className="mt-0.5 whitespace-pre-line">{proposal.learning_plan}</dd>
              </div>
              <div>
                <dt className="text-sm font-bold text-muted-ink">What is included</dt>
                <dd className="mt-0.5 whitespace-pre-line">{proposal.scope}</dd>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <dt className="text-sm font-bold text-muted-ink">Sessions</dt>
                  <dd>
                    {proposal.session_count} × {proposal.session_minutes} minutes
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-bold text-muted-ink">Available</dt>
                  <dd>{proposal.availability_note}</dd>
                </div>
              </div>
              {proposal.talent_skills.length ? (
                <div>
                  <dt className="text-sm font-bold text-muted-ink">Verified skills</dt>
                  <dd className="mt-1 flex flex-wrap gap-1.5">
                    {proposal.talent_skills.map((skill) => (
                      <span key={skill} className="rounded-md bg-lavender px-2 py-0.5 text-sm font-semibold">
                        {skill}
                      </span>
                    ))}
                  </dd>
                </div>
              ) : null}
            </dl>

            <div className="mt-4">
              <BuyerFeeBreakdown fees={proposal.fees} />
            </div>
            <p className="mt-2 text-sm text-muted-ink">Offer valid until {date(proposal.expires_at)}.</p>

            <div className="mt-auto flex flex-wrap items-center gap-2.5 pt-4">
              {proposal.selectable ? (
                <ActionForm action={selectProposalAction} hideSummary={false}>
                  <input type="hidden" name="proposalId" value={proposal.id} />
                  {request.org_id ? <input type="hidden" name="orgId" value={request.org_id} /> : null}
                  <SubmitButton pendingLabel="Choosing…">Choose {proposal.talent_name.split(" ")[0]}</SubmitButton>
                </ActionForm>
              ) : null}
              <form action={openProposalConversationAction}>
                <input type="hidden" name="proposalId" value={proposal.id} />
                <input type="hidden" name="returnTo" value={messagesBase} />
                <button type="submit" className="btn btn-secondary">
                  Ask a question
                </button>
              </form>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-ink">Choosing a proposal creates a booking and fixes the scope and price. You pay on the next step; other proposals stay open until your payment is confirmed.</p>
    </div>
  );
}
