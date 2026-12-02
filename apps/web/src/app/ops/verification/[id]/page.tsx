import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ORG_TYPES } from "@afterclass/core";
import { verification } from "@afterclass/server";
import { CheckGroup, NotesPanel, Panel, StatePill, load } from "@/components/ops/ui";
import { ActionForm, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { DefinitionList, Notice, PageHeader } from "@/components/ui/primitives";
import { dateTime, isUuid, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addVerificationNoteAction, decideVerificationAction, downloadEvidenceAction } from "../../actions";

export const metadata: Metadata = { title: "Verification case" };

const EVIDENCE_KIND: Record<string, string> = {
  identity: "Identity",
  qualification: "Qualification",
  teaching: "Teaching experience",
  business_registration: "Business registration",
  service_offering: "Service offering",
  other: "Other",
};

interface Skill {
  slug: string;
  name: string;
  verified: boolean;
}
interface PortfolioItem {
  kind: string;
  title: string;
  organisation: string | null;
  start_year: number | null;
  end_year: number | null;
}

const text = (value: unknown): string => (typeof value === "string" && value.trim() !== "" ? value : "—");

export default async function VerificationCasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("verification.review");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const record = await load(verification.getVerificationCase(actor, id));
  const talent = record.talent;
  const organisation = record.organisation;
  const skills = ((talent?.skills as Skill[] | null) ?? []).filter(Boolean);
  const portfolio = ((talent?.portfolio as PortfolioItem[] | null) ?? []).filter(Boolean);
  const name = text(talent?.display_name ?? organisation?.legal_name);
  const ownCase = record.submitted_by === actor.accountId || record.account_id === actor.accountId;

  return (
    <>
      <PageHeader
        back={{ href: "/ops/verification", label: "Verification queue" }}
        eyebrow={record.subject_kind === "talent" ? "Specialist application" : "Partner organisation application"}
        title={name}
        actions={<StatePill state={record.status} />}
        lede={`Submitted ${dateTime(record.submitted_at)}`}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          {talent ? (
            <Panel title="Profile as submitted">
              <DefinitionList
                items={[
                  { term: "Headline", value: text(talent.headline) },
                  { term: "About", value: text(talent.bio) },
                  { term: "Qualifications claimed", value: text(talent.qualifications) },
                  { term: "Teaching experience", value: text(talent.teaching_experience) },
                  { term: "Languages", value: Array.isArray(talent.languages) ? (talent.languages as string[]).join(", ") : "—" },
                  { term: "Rate", value: typeof talent.hourly_rate_minor === "number" ? `${money(talent.hourly_rate_minor)} per hour` : "—" },
                  { term: "Time zone", value: text(talent.timezone) },
                  { term: "Account email", value: text(talent.email) },
                  { term: "Account created", value: dateTime(talent.account_created_at as string | null) },
                ]}
              />
              {portfolio.length > 0 ? (
                <>
                  <h3 className="mt-5 font-display font-bold">Qualifications and experience listed</h3>
                  <ul className="mt-2 space-y-1.5">
                    {portfolio.map((item, index) => (
                      <li key={`${item.title}-${index}`} className="text-[0.9375rem]">
                        <span className="font-semibold">{item.title}</span>
                        {item.organisation ? ` · ${item.organisation}` : ""}
                        {item.start_year || item.end_year ? ` · ${item.start_year ?? ""}${item.end_year ? `–${item.end_year}` : item.start_year ? "–present" : ""}` : ""}
                        <span className="ml-2 text-sm text-muted-ink">({item.kind})</span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : null}
            </Panel>
          ) : null}

          {organisation ? (
            <Panel title="Organisation as submitted">
              <DefinitionList
                items={[
                  { term: "Legal name", value: text(organisation.legal_name) },
                  { term: "Trading name", value: text(organisation.trading_name) },
                  { term: "Type", value: ORG_TYPES.find((t) => t.value === organisation.org_type)?.label ?? text(organisation.org_type) },
                  { term: "Country", value: text(organisation.country) },
                  { term: "Registration number", value: text(organisation.registration_number) },
                  {
                    term: "Website",
                    value:
                      typeof organisation.website === "string" && organisation.website ? (
                        <a href={organisation.website} className="link break-all" target="_blank" rel="noreferrer noopener">
                          {organisation.website}
                        </a>
                      ) : (
                        "—"
                      ),
                  },
                  { term: "Services offered", value: text(organisation.service_description) },
                  { term: "How learners authorise support", value: text(organisation.learner_authorisation_process) },
                  { term: "Representative", value: `${text(organisation.representative_name)} (${text(organisation.representative_role)})` },
                  { term: "Representative email", value: text(organisation.representative_email) },
                  { term: "Billing email", value: text(organisation.billing_email) },
                ]}
              />
              <Notice tone="info" className="mt-4" title="What to check">
                Review the organisation&rsquo;s actual public offering, not only this description. Decline businesses that sell completed assessments, exam help or anything a learner would submit as their own.
              </Notice>
            </Panel>
          ) : null}

          <Panel title="Applicant's statement">
            <p className="whitespace-pre-line break-words">{record.statement || "No statement supplied."}</p>
          </Panel>

          <Panel title="Evidence">
            {record.evidence.length === 0 ? (
              <p className="text-muted-ink">No evidence was supplied with this application.</p>
            ) : (
              <ul className="divide-y divide-line">
                {record.evidence.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{EVIDENCE_KIND[item.kind] ?? item.kind}</p>
                      <p className="break-words text-[0.9375rem]">{item.description}</p>
                      {item.reference_url ? (
                        <a href={item.reference_url} className="link break-all text-sm" target="_blank" rel="noreferrer noopener">
                          {item.reference_url}
                        </a>
                      ) : null}
                    </div>
                    {item.file_id ? (
                      item.scan_state === "clean" ? (
                        <form action={downloadEvidenceAction}>
                          <input type="hidden" name="fileId" value={item.file_id} />
                          <button type="submit" className="btn btn-secondary btn-sm">
                            Download {item.file_name ?? "file"}
                          </button>
                        </form>
                      ) : (
                        <StatePill state="rejected" label="File failed safety check" />
                      )
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-sm text-muted-ink">Evidence is private to verification staff. Opening this case and downloading a file are both recorded in the audit log.</p>
          </Panel>
        </div>

        <div className="space-y-5">
          {record.status === "pending" ? (
            ownCase ? (
              <Notice tone="warning" title="You cannot decide this case">
                It is your own application. Another verifier has to review it.
              </Notice>
            ) : (
              <Panel title="Decision">
                <ActionForm action={decideVerificationAction} className="space-y-4">
                  <input type="hidden" name="id" value={record.id} />
                  <Select
                    name="decision"
                    label="Outcome"
                    required
                    placeholder="Choose an outcome"
                    options={[
                      { value: "approve", label: "Approve" },
                      { value: "clarify", label: "Ask the applicant for clarification" },
                      { value: "reject", label: "Reject" },
                    ]}
                  />
                  {talent && skills.length > 0 ? (
                    <>
                      <input type="hidden" name="skillChoice" value="1" />
                      <CheckGroup
                        legend="Skills the evidence supports"
                        name="skills"
                        hint="Used when approving. Only ticked skills are shown as verified and matched to requests."
                        options={skills.map((skill) => ({ value: skill.slug, label: skill.name, defaultChecked: true }))}
                      />
                    </>
                  ) : null}
                  <TextArea name="reason" label="Reason" rows={4} required hint="The applicant sees this if you ask for clarification or reject. It is stored with your name and the policy version." />
                  <SubmitButton pendingLabel="Recording…">Record decision</SubmitButton>
                </ActionForm>
              </Panel>
            )
          ) : (
            <Panel title="Decision">
              <DefinitionList
                items={[
                  { term: "Outcome", value: <StatePill state={record.status} /> },
                  { term: "Decided by", value: record.decided_by_name ?? "—" },
                  { term: "Decided", value: dateTime(record.decided_at) },
                  { term: "Reason", value: record.decision_reason ?? "—" },
                  { term: "Policy version", value: record.policy_version ?? "—" },
                ]}
              />
              {record.status === "clarification" ? <p className="mt-3 text-sm text-muted-ink">Waiting for the applicant to respond. The case returns to the queue when they do.</p> : null}
            </Panel>
          )}
          <NotesPanel notes={record.notes} action={addVerificationNoteAction} hiddenName="id" hiddenValue={record.id} />
        </div>
      </div>
    </>
  );
}
