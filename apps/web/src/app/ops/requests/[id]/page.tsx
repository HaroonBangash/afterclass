import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { REQUEST_STATE_LABEL, STUDY_LEVELS, type RequestState } from "@afterclass/core";
import { automation, listTransitions, requests } from "@afterclass/server";
import { Panel, ScreeningPanel, StatePill, humanise, load } from "@/components/ops/ui";
import { ActionForm, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Avatar, DefinitionList, Notice, PageHeader, StatusPill } from "@/components/ui/primitives";
import { dateTime, isUuid, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { decideRequestAction } from "../../actions";

export const metadata: Metadata = { title: "Review request" };

const AUTHORITY: Record<string, string> = {
  written_consent: "Written consent from the learner",
  service_agreement: "Service agreement with the learner",
  enrolment_terms: "Enrolment terms accepted by the learner",
};

export default async function RequestReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("requests.moderate");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const request = await load(requests.getRequestForReview(actor, id));
  const awaiting = request.state === "submitted" || request.state === "in_review";
  const [suggestions, history] = await Promise.all([
    awaiting || request.state === "open" ? automation.suggestTalentForRequest(actor, id) : Promise.resolve([]),
    listTransitions("request", id),
  ]);
  const own = request.buyer_id === actor.accountId;

  return (
    <>
      <PageHeader
        back={{ href: "/ops/requests", label: "Request review" }}
        eyebrow={`${request.subject} · ${request.category}`}
        title={request.title}
        actions={<StatePill state={request.state} label={REQUEST_STATE_LABEL[request.state as RequestState]} />}
        lede={`Revision ${request.revision} · submitted ${dateTime(request.submitted_at)}`}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="What the buyer asked for">
            <DefinitionList
              items={[
                { term: "Learning goal", value: request.learning_goal },
                { term: "Level", value: STUDY_LEVELS.find((level) => level.value === request.level)?.label ?? request.level },
                { term: "What their institution allows", value: request.institutional_rules },
                { term: "Preferred times", value: `${request.preferred_times} (${request.timezone})` },
                { term: "Sessions", value: String(request.session_count) },
                { term: "Budget", value: money(request.budget_minor, request.currency) },
                ...(request.direct_talent_name ? [{ term: "Direct request to", value: request.direct_talent_name }] : []),
              ]}
            />
          </Panel>

          <Panel
            title="Who is buying"
            action={request.buyer_type === "partner" ? <StatusPill tone="info">Partner organisation</StatusPill> : <StatusPill tone="neutral">Student</StatusPill>}
          >
            {request.buyer_type === "partner" ? (
              <>
                <DefinitionList
                  items={[
                    { term: "Organisation", value: request.org_name ?? "—" },
                    { term: "Submitted by", value: request.buyer_name },
                    { term: "Learner reference", value: request.learner_pseudonym ?? "—" },
                    { term: "Authority recorded", value: request.learner_authority ? (AUTHORITY[request.learner_authority] ?? request.learner_authority) : "—" },
                    { term: "Institutional limits recorded", value: request.learner_limits ?? "—" },
                  ]}
                />
                <Notice tone="info" className="mt-4">
                  Partner requests get exactly the same review as student requests. An intermediary cannot be used to arrange work a student could not ask for directly.
                </Notice>
              </>
            ) : (
              <DefinitionList items={[{ term: "Student", value: request.buyer_name }]} />
            )}
          </Panel>

          <ScreeningPanel screening={request.screening} subject="request" />

          <Panel title="History">
            <ol className="space-y-2 text-[0.9375rem]">
              {history.map((step, index) => (
                <li key={index} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">
                    {step.from_state ? `${humanise(step.from_state)} → ` : ""}
                    {humanise(step.to_state)}
                  </span>
                  <span className="text-muted-ink">
                    {step.actor_name ?? humanise(step.actor_kind)} · {dateTime(step.created_at)}
                  </span>
                  {step.reason ? <span className="w-full text-muted-ink">“{step.reason}”</span> : null}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-5">
          {awaiting ? (
            own ? (
              <Notice tone="warning" title="You cannot review your own request" />
            ) : (
              <Panel title="Eligibility decision">
                <ActionForm action={decideRequestAction} className="space-y-4">
                  <input type="hidden" name="id" value={request.id} />
                  <Select
                    name="decision"
                    label="Outcome"
                    required
                    placeholder="Choose an outcome"
                    options={[
                      { value: "approve", label: "Approve — open to verified specialists" },
                      { value: "clarify", label: "Ask the buyer to clarify" },
                      { value: "reject", label: "Reject — not something AfterClass supports" },
                    ]}
                    hint="If it is unclear whether this is teaching or work done for the learner, ask for clarification rather than guessing."
                  />
                  <TextArea name="reason" label="Reason" rows={4} required hint="The buyer sees this when you ask for clarification or reject. It is stored with your name and the policy version." />
                  {request.screening?.verdict === "likely_prohibited" ? (
                    <Notice tone="danger" title="Screening flagged this as likely prohibited">
                      Approving it is recorded as an explicit override of the screening result.
                    </Notice>
                  ) : null}
                  <SubmitButton pendingLabel="Recording…">Record decision</SubmitButton>
                </ActionForm>
              </Panel>
            )
          ) : (
            <Panel title="Decision">
              <DefinitionList
                items={[
                  { term: "State", value: <StatePill state={request.state} label={REQUEST_STATE_LABEL[request.state as RequestState]} /> },
                  { term: "Reason given", value: request.moderation_reason ?? "—" },
                  { term: "Proposals so far", value: String(request.proposal_count) },
                  ...(request.expires_at ? [{ term: "Open until", value: dateTime(request.expires_at) }] : []),
                ]}
              />
            </Panel>
          )}

          {suggestions.length > 0 ? (
            <Panel title="Specialists who could match">
              <p className="mb-3 text-sm text-muted-ink">
                Rule-based suggestion from verified skills, availability and track record. It contacts nobody and changes nothing: approving the request is what notifies eligible specialists.
              </p>
              <ul className="space-y-3">
                {suggestions.map((suggestion) => (
                  <li key={suggestion.talent.account_id} className="flex items-start gap-3">
                    <Avatar name={suggestion.talent.display_name} hue={suggestion.talent.avatar_hue} size="sm" />
                    <div className="min-w-0">
                      <p className="font-semibold">
                        {suggestion.talent.display_name} <span className="font-normal text-muted-ink">· {money(suggestion.talent.hourly_rate_minor)}/hr</span>
                      </p>
                      <ul className="mt-0.5 list-disc pl-5 text-sm text-muted-ink">
                        {suggestion.reasons.map((reason) => (
                          <li key={reason}>{reason}</li>
                        ))}
                      </ul>
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
