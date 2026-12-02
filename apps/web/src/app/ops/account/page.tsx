import type { Metadata } from "next";
import { STAFF_ROLE_LABEL } from "@afterclass/core";
import { identity } from "@afterclass/server";
import { Panel } from "@/components/ops/ui";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { DefinitionList, PageHeader, StatusPill } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { changeStaffPasswordAction, revokeStaffSessionAction } from "../actions";

export const metadata: Metadata = { title: "Account security" };

export default async function StaffAccountPage() {
  const actor = await requireStaff("ops.overview.view");
  const sessions = await identity.listSessions(actor);

  return (
    <>
      <PageHeader title="Account security" lede="Your own staff identity. Roles are changed by an administrator." />
      <div className="grid gap-5 xl:grid-cols-2">
        <div className="space-y-5">
          <Panel title="You">
            <DefinitionList
              items={[
                { term: "Name", value: actor.displayName },
                { term: "Email", value: actor.email },
                { term: "Roles", value: actor.staffRoles.map((role) => STAFF_ROLE_LABEL[role]).join(", ") },
                { term: "Two-step verification", value: <StatusPill tone="positive">On — required for staff</StatusPill> },
              ]}
            />
            <p className="mt-3 text-sm text-muted-ink">Staff cannot switch two-step verification off. If you lose your authenticator, use a recovery code and ask an administrator to help you re-enrol.</p>
          </Panel>
          <Panel title="Change password">
            <ActionForm action={changeStaffPasswordAction} className="space-y-4" resetOnSuccess>
              <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" required />
              <Field name="newPassword" label="New password" type="password" autoComplete="new-password" required hint="At least 12 characters. Changing it signs out your other sessions." />
              <SubmitButton variant="secondary" pendingLabel="Saving…">
                Change password
              </SubmitButton>
            </ActionForm>
          </Panel>
        </div>
        <Panel title="Signed-in sessions">
          <ul className="divide-y divide-line">
            {sessions.map((session) => (
              <li key={session.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">
                    {session.current ? "This session" : "Another session"} <span className="font-normal text-muted-ink">· {session.client}</span>
                  </p>
                  <p className="break-words text-sm text-muted-ink">{session.user_agent ?? "Unknown browser"}</p>
                  <p className="text-xs text-muted-ink">
                    Started {dateTime(session.created_at)} · last active {dateTime(session.last_seen_at)} · expires {dateTime(session.expires_at)}
                  </p>
                </div>
                {session.current ? (
                  <StatusPill tone="info">Current</StatusPill>
                ) : (
                  <ActionForm action={revokeStaffSessionAction}>
                    <input type="hidden" name="id" value={session.id} />
                    <SubmitButton variant="danger" size="sm" pendingLabel="Signing out…">
                      Sign out
                    </SubmitButton>
                  </ActionForm>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-ink">Staff sessions expire after 12 hours. Sign out anything you do not recognise and change your password.</p>
        </Panel>
      </div>
    </>
  );
}
