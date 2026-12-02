import type { Metadata } from "next";
import { identity } from "@afterclass/server";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog";
import { ButtonLink, Card, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { changePasswordAction, disableMfaAction, revokeSessionAction } from "../actions";
import { SettingsNav } from "../settings-nav";

export const metadata: Metadata = { title: "Sign-in and security" };

function deviceName(session: { client: string; device_label: string | null; user_agent: string | null }): string {
  if (session.device_label) return session.device_label;
  const agent = session.user_agent ?? "";
  const browser = /Edg\//.test(agent) ? "Edge" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : null;
  const system = /Windows/.test(agent) ? "Windows" : /Mac OS X|Macintosh/.test(agent) ? "macOS" : /Android/.test(agent) ? "Android" : /iPhone|iPad/.test(agent) ? "iOS" : /Linux/.test(agent) ? "Linux" : null;
  if (browser || system) return [browser, system].filter(Boolean).join(" on ");
  return session.client === "mobile" ? "AfterClass mobile app" : "Web browser";
}

export default async function SecuritySettingsPage() {
  const actor = await requireMember();
  const sessions = await identity.listSessions(actor);
  return (
    <>
      <PageHeader title="Profile and settings" />
      <SettingsNav current="security" />
      <div className="grid gap-10 lg:grid-cols-2">
        <section aria-labelledby="password">
          <SectionHeading id="password">Password</SectionHeading>
          <ActionForm action={changePasswordAction} className="space-y-4" resetOnSuccess>
            <Field name="currentPassword" label="Current password" type="password" autoComplete="current-password" required />
            <Field name="newPassword" label="New password" type="password" autoComplete="new-password" required hint="At least 12 characters. Changing it signs out your other devices." />
            <SubmitButton pendingLabel="Saving…">Change password</SubmitButton>
          </ActionForm>
        </section>

        <section aria-labelledby="mfa">
          <SectionHeading id="mfa">Two-step verification</SectionHeading>
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <StatusPill tone={actor.mfaEnrolled ? "positive" : "neutral"}>{actor.mfaEnrolled ? "On" : "Off"}</StatusPill>
              {actor.mfaEnrolled ? (
                <DialogButton label="Turn off" title="Turn off two-step verification?" variant="danger" size="sm">
                  <ActionForm action={disableMfaAction} className="space-y-4">
                    <p className="text-muted-ink">Your account will be protected by your password alone. Enter your password to confirm.</p>
                    <Field name="password" label="Password" type="password" autoComplete="current-password" required />
                    <SubmitButton variant="danger" pendingLabel="Turning off…">
                      Turn off
                    </SubmitButton>
                  </ActionForm>
                </DialogButton>
              ) : (
                <ButtonLink href="/mfa/setup" size="sm">
                  Set up
                </ButtonLink>
              )}
            </div>
            <p className="mt-3 text-[0.9375rem] text-muted-ink">
              With two-step verification, signing in needs your password and a code from an authenticator app. Recommended if you receive payouts or manage an organisation.
            </p>
          </Card>
        </section>

        <section aria-labelledby="sessions" className="lg:col-span-2">
          <SectionHeading id="sessions">Where you are signed in</SectionHeading>
          <ul className="space-y-2.5">
            {sessions.map((session) => (
              <li key={session.id} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-bold">
                    {deviceName(session)} {session.current ? <StatusPill tone="positive">This device</StatusPill> : null}
                  </p>
                  <p className="text-sm text-muted-ink">
                    Signed in {dateTime(session.created_at, actor.timezone)} · last active {dateTime(session.last_seen_at, actor.timezone)}
                  </p>
                </div>
                {!session.current ? (
                  <form action={revokeSessionAction}>
                    <input type="hidden" name="sessionId" value={session.id} />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      Sign out this device
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-ink">Do not recognise a device? Sign it out, then change your password.</p>
        </section>
      </div>
    </>
  );
}
