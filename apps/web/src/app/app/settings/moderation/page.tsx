import type { Metadata } from "next";
import Link from "next/link";
import { moderation } from "@afterclass/server";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { EmptyState, Notice, PageHeader, StatusPill } from "@/components/ui/primitives";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { submitAppealAction } from "../actions";
import { SettingsNav } from "../settings-nav";

export const metadata: Metadata = { title: "Moderation decisions" };

const ACTION_LABEL: Record<string, string> = { hide: "Hidden from view", remove: "Removed", warn: "Reminder about the guidelines" };
const TYPE_LABEL: Record<string, string> = { post: "A post", comment: "A reply", message: "A message", review: "A review", listing: "A service listing", profile: "Your profile" };

export default async function ModerationSettingsPage() {
  const actor = await requireMember();
  const decisions = await moderation.listMyModerationDecisions(actor);
  return (
    <>
      <PageHeader title="Profile and settings" />
      <SettingsNav current="moderation" />
      <div className="max-w-3xl">
        <p className="mb-5 text-muted-ink">
          When a moderator acts on something you shared, the decision and the reason are shown here. If you think we got it wrong you can appeal once, and a different member of the team will look again. Our{" "}
          <Link href="/community-guidelines" className="link">
            Community Guidelines
          </Link>{" "}
          explain what is and is not allowed.
        </p>
        {actor.status === "suspended" ? (
          <Notice tone="danger" title="Your account is suspended" className="mb-6">
            <ActionForm action={submitAppealAction} className="mt-3 space-y-3">
              <input type="hidden" name="objectType" value="account" />
              <input type="hidden" name="objectId" value={actor.accountId} />
              <TextArea name="statement" label="Appeal the suspension" required rows={3} hint="Explain what you think we misunderstood." />
              <SubmitButton size="sm" variant="secondary" pendingLabel="Sending…">
                Send appeal
              </SubmitButton>
            </ActionForm>
          </Notice>
        ) : null}
        {decisions.length === 0 ? (
          <EmptyState title="Nothing here" mark="✓">
            No moderation decisions have been made about anything you have shared.
          </EmptyState>
        ) : (
          <ul className="space-y-4">
            {decisions.map((decision) => (
              <li key={decision.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-bold">
                    {TYPE_LABEL[decision.object_type] ?? "Something you shared"} · {ACTION_LABEL[decision.action] ?? decision.action}
                  </p>
                  <span className="text-sm text-muted-ink">{date(decision.decided_at)}</span>
                </div>
                {decision.decision_reason ? <p className="mt-2 whitespace-pre-line">{decision.decision_reason}</p> : null}
                <div className="mt-3">
                  {decision.appeal_status ? (
                    <StatusPill tone={decision.appeal_status === "upheld" ? "positive" : decision.appeal_status === "declined" ? "neutral" : "info"}>
                      Appeal {decision.appeal_status === "open" ? "under review" : decision.appeal_status}
                    </StatusPill>
                  ) : (
                    <details>
                      <summary className="link cursor-pointer text-sm">Appeal this decision</summary>
                      <ActionForm action={submitAppealAction} className="mt-3 space-y-3">
                        <input type="hidden" name="objectType" value="moderation_case" />
                        <input type="hidden" name="objectId" value={decision.id} />
                        <TextArea name="statement" label="Why should we look again?" required rows={3} />
                        <SubmitButton size="sm" pendingLabel="Sending…">
                          Send appeal
                        </SubmitButton>
                      </ActionForm>
                    </details>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
