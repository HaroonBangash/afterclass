import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { REPORT_REASONS, staffCan } from "@afterclass/core";
import { moderation } from "@afterclass/server";
import { NotesPanel, Panel, ScreeningPanel, StatePill, humanise, load } from "@/components/ops/ui";
import { ActionForm, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { DefinitionList, Notice, PageHeader } from "@/components/ui/primitives";
import { dateTime, isUuid } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addModerationNoteAction, decideModerationAction } from "../../actions";

export const metadata: Metadata = { title: "Moderation case" };

const ACTIONS = [
  { value: "dismiss", label: "Dismiss — no breach; restore if hidden" },
  { value: "warn", label: "Warn the member — leave the content up" },
  { value: "hide", label: "Hide the content" },
  { value: "remove", label: "Remove the content" },
  { value: "escalate", label: "Escalate — mark urgent for a senior decision" },
];

export default async function ModerationCasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("reports.handle");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const record = await load(moderation.getModerationCase(actor, id));
  const open = ["open", "review", "appealed"].includes(record.status);
  // Deciding needs a narrower permission than viewing, depending on what the case is about.
  const needed = record.object_type === "post" || record.object_type === "comment" ? "community.moderate" : record.object_type === "listing" ? "listings.moderate" : "reports.handle";
  const canDecide = staffCan(actor.staffRoles, needed) && record.subject_account_id !== actor.accountId;

  return (
    <>
      <PageHeader
        back={{ href: "/ops/moderation", label: "Reports and moderation" }}
        eyebrow={record.source === "report" ? "Member report" : "Flagged by screening"}
        title={`${humanise(record.object_type)} under review`}
        actions={
          <>
            <StatePill state={record.severity} label={`${humanise(record.severity)} severity`} />
            <StatePill work state={record.status} />
          </>
        }
        lede={`Opened ${dateTime(record.created_at)}`}
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="The item" action={record.evidence.status ? <StatePill state={record.evidence.status} label={`Currently ${record.evidence.status}`} /> : null}>
            {record.evidence.context ? <p className="mb-2 text-sm font-semibold text-muted-ink">{record.evidence.context}</p> : null}
            {record.evidence.title ? <p className="font-display text-lg font-bold">{record.evidence.title}</p> : null}
            {record.evidence.body ? (
              <blockquote className="mt-2 whitespace-pre-line break-words rounded-md border-l-4 border-grape bg-grape-wash px-4 py-3">{record.evidence.body}</blockquote>
            ) : (
              <p className="text-muted-ink">The content is no longer available.</p>
            )}
            <p className="mt-3 text-sm text-muted-ink">Only the reported item is shown. Private conversations and the member&rsquo;s other activity are not opened for a moderation case.</p>
          </Panel>

          {record.evidence.screening ? <ScreeningPanel screening={record.evidence.screening} subject="item" /> : null}

          {record.reports.length > 0 ? (
            <Panel title={`Reports (${record.reports.length})`}>
              <ul className="divide-y divide-line">
                {record.reports.map((report, index) => (
                  <li key={index} className="py-2.5">
                    <p className="font-semibold">{REPORT_REASONS.find((r) => r.value === report.reason)?.label ?? humanise(report.reason)}</p>
                    {report.detail ? <p className="break-words text-[0.9375rem]">{report.detail}</p> : null}
                    <p className="text-sm text-muted-ink">{dateTime(report.created_at)}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm text-muted-ink">Reporters are not identified here, so a decision cannot be influenced by who raised it.</p>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-5">
          <Panel title="About the member">
            <DefinitionList
              items={[
                {
                  term: "Member",
                  value: record.subject_account_id ? (
                    staffCan(actor.staffRoles, "users.view") ? (
                      <Link href={`/ops/people/${record.subject_account_id}`} className="link">
                        {record.subject_name ?? "Account"}
                      </Link>
                    ) : (
                      (record.subject_name ?? "—")
                    )
                  ) : (
                    "—"
                  ),
                },
                { term: "Earlier cases upheld", value: String(record.history.upheld) },
                { term: "Other open cases", value: String(record.history.open) },
              ]}
            />
            {record.history.upheld >= 2 ? (
              <Notice tone="warning" className="mt-3" title="Repeat pattern">
                Two or more earlier cases about this member were upheld. Consider escalating so that an administrator can review the account.
              </Notice>
            ) : null}
          </Panel>

          {open ? (
            canDecide ? (
              <Panel title="Decision">
                <ActionForm action={decideModerationAction} className="space-y-4">
                  <input type="hidden" name="id" value={record.id} />
                  <Select name="action" label="Action" required placeholder="Choose an action" options={ACTIONS} />
                  <TextArea name="reason" label="Reason" rows={4} required hint="Cite the guideline that applies. The member can read the decision and appeal it." />
                  <SubmitButton pendingLabel="Recording…">Record decision</SubmitButton>
                </ActionForm>
              </Panel>
            ) : (
              <Notice tone="info" title="You can view this case but not decide it">
                {record.subject_account_id === actor.accountId ? "It is about your own content." : `Deciding a ${humanise(record.object_type).toLowerCase()} case needs the ${needed} permission.`}
              </Notice>
            )
          ) : (
            <Panel title="Decision">
              <DefinitionList
                items={[
                  { term: "Action", value: record.action ? humanise(record.action) : "—" },
                  { term: "Reason", value: record.decision_reason ?? "—" },
                  { term: "Decided", value: dateTime(record.decided_at) },
                ]}
              />
            </Panel>
          )}

          {record.appeal ? (
            <Panel title="Appeal" action={<StatePill work state={record.appeal.status} />}>
              <p className="whitespace-pre-line break-words">{record.appeal.statement}</p>
              <p className="mt-2 text-sm text-muted-ink">
                Submitted {dateTime(record.appeal.created_at)}. Appeals are decided on the{" "}
                <Link href="/ops/appeals" className="link">
                  appeals page
                </Link>{" "}
                by someone other than the original moderator.
              </p>
            </Panel>
          ) : null}

          <NotesPanel notes={record.notes} action={addModerationNoteAction} hiddenName="id" hiddenValue={record.id} />
        </div>
      </div>
    </>
  );
}
