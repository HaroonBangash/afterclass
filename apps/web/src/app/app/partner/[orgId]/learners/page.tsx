import type { Metadata } from "next";
import { organisations } from "@afterclass/server";
import { DialogButton } from "@/components/ui/dialog";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { ButtonLink, Card, DefinitionList, EmptyState, Notice, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { createLearnerRefAction, revokeLearnerRefAction } from "@/features/partner/actions";
import { NotForYourRole, can, getOrg, isApproved } from "@/features/partner/org";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Learner references" };

const BASIS: Record<string, string> = {
  written_consent: "Written consent from the learner",
  service_agreement: "Our service agreement with the learner",
  enrolment_terms: "Our enrolment terms",
};

export default async function LearnersPage({ params }: PageProps<"/app/partner/[orgId]/learners">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;

  if (!can(org, "org.learners.view")) {
    return (
      <>
        <PageHeader title="Learner references" />
        <NotForYourRole org={org} what="Learner information" who="Only the owner and coordinators can see learner references, so that learner information reaches as few people as possible." />
      </>
    );
  }

  const learners = await organisations.listLearnerRefs(actor, org.id);
  const canManage = can(org, "org.learners.manage");
  const approved = isApproved(org);

  return (
    <>
      <PageHeader
        title="Learner references"
        lede="A reference stands in for one of your authorised adult learners, so you can request support for them without creating an AfterClass account in their name."
        actions={learners.some((l) => l.usable) && can(org, "org.requests.manage") && approved ? <ButtonLink href={`${base}/requests/new`}>New request</ButtonLink> : undefined}
      />

      <Notice tone="info" title="We keep as little about your learners as possible" className="mb-8">
        No names, email addresses, student numbers or documents are stored here. Each learner gets a code such as AC-L001. Specialists never see who the learner is: they see
        the learning need only, and the code once a booking is made.
      </Notice>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <section aria-labelledby="list">
          <SectionHeading id="list">Your references</SectionHeading>
          {learners.length === 0 ? (
            <EmptyState title="No learner references yet" mark="◇">
              {approved ? "Record a learner's authority using the form, then post a request for them." : "You can add learner references once the organisation has been verified."}
            </EmptyState>
          ) : (
            <ul className="space-y-3">
              {learners.map((learner) => {
                const expired = !learner.usable && !learner.revoked_at;
                return (
                  <li key={learner.id} className="card p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-display text-lg font-bold">
                          {learner.pseudonym}
                          {learner.label ? <span className="ml-2 font-sans text-base font-semibold text-muted-ink">{learner.label}</span> : null}
                        </h3>
                        <p className="text-sm text-muted-ink">Created {date(learner.created_at)}</p>
                      </div>
                      {learner.usable ? (
                        <StatusPill tone="positive">Authority current</StatusPill>
                      ) : learner.revoked_at ? (
                        <StatusPill tone="neutral">Authority withdrawn</StatusPill>
                      ) : (
                        <StatusPill tone="warning">Authority expired</StatusPill>
                      )}
                    </div>
                    <DefinitionList
                      className="mt-2"
                      items={[
                        { term: "Purpose", value: learner.purpose },
                        { term: "Authority", value: `${BASIS[learner.authority_basis] ?? learner.authority_basis} — ${learner.authority_reference}` },
                        { term: "Institutional limits", value: learner.institutional_limits },
                        { term: "Data sharing", value: learner.data_sharing_basis },
                        ...(learner.authority_expires_at ? [{ term: "Authority expires", value: date(`${learner.authority_expires_at}T00:00:00Z`, "UTC") }] : []),
                        ...(learner.revoked_at ? [{ term: "Withdrawn", value: date(learner.revoked_at) }] : []),
                      ]}
                    />
                    {expired ? <p className="mt-2 text-sm text-warning-ink">New requests are blocked until current authority is recorded. Create a new reference with the renewed authority.</p> : null}
                    {learner.usable && canManage ? (
                      <div className="mt-3 flex flex-wrap gap-2.5">
                        {can(org, "org.requests.manage") && approved ? (
                          <ButtonLink href={`${base}/requests/new?learner=${learner.id}`} size="sm" variant="secondary">
                            Request support
                          </ButtonLink>
                        ) : null}
                        <DialogButton label="Withdraw authority" title={`Withdraw authority for ${learner.pseudonym}?`} variant="quiet" size="sm">
                          <ActionForm action={revokeLearnerRefAction} className="space-y-4">
                            <input type="hidden" name="orgId" value={org.id} />
                            <input type="hidden" name="learnerRefId" value={learner.id} />
                            <p className="text-muted-ink">
                              Use this when the learner withdraws consent or leaves your service. No new requests can be made for them. Bookings already under way are not
                              cancelled automatically; contact support if one should stop.
                            </p>
                            <TextArea name="reason" label="Reason" required rows={3} />
                            <SubmitButton variant="danger" pendingLabel="Withdrawing…">
                              Withdraw authority
                            </SubmitButton>
                          </ActionForm>
                        </DialogButton>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-labelledby="create">
          <SectionHeading id="create">Record a new learner</SectionHeading>
          {!approved ? (
            <Notice tone="info">Learner references can be added once the organisation has been verified.</Notice>
          ) : !canManage ? (
            <Notice tone="info">Your role can view learner references but not create them.</Notice>
          ) : (
            <Card>
              <ActionForm action={createLearnerRefAction} resetOnSuccess className="space-y-4">
                <input type="hidden" name="orgId" value={org.id} />
                <Field name="label" label="Your own label" maxLength={60} placeholder="e.g. Evening cohort A" hint="For your team's reference only. Do not use the learner's name, email or any ID number." />
                <TextArea name="purpose" label="What support is this learner seeking?" required rows={2} maxLength={600} />
                <Select
                  name="authorityBasis"
                  label="How did the learner authorise this?"
                  required
                  placeholder="Choose one"
                  options={Object.entries(BASIS).map(([value, label]) => ({ value, label }))}
                />
                <Field name="authorityReference" label="Your reference for that authority" required maxLength={160} placeholder="e.g. Service agreement NT-2026-014" hint="So you can produce it if asked. Do not paste the document." />
                <TextArea name="institutionalLimits" label="What does the learner's institution allow?" required rows={2} maxLength={800} placeholder="e.g. Tutoring and explanation only; no work on assessed submissions." />
                <TextArea name="dataSharingBasis" label="What has the learner agreed can be shared with a specialist?" required rows={2} maxLength={600} placeholder="e.g. Subject, level and availability." />
                <Field name="authorityExpiresAt" label="Authority valid until" type="date" hint="Leave empty if it has no end date." />
                <div className="space-y-3 rounded-lg bg-grape-wash p-4">
                  <Checkbox name="adultConfirmed" label="This learner is an adult aged 18 or over." />
                  <Checkbox name="learnerInformed" label="The learner knows that a specialist arranged through AfterClass will teach them, and what is shared." />
                </div>
                <SubmitButton pendingLabel="Saving…">Create learner reference</SubmitButton>
              </ActionForm>
            </Card>
          )}
        </section>
      </div>
    </>
  );
}
