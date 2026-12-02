import type { Metadata } from "next";
import Link from "next/link";
import { community, identity } from "@afterclass/server";
import { ActionForm, Checkbox, Field, SubmitButton, TextArea } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog";
import { Card, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { blockAction } from "@/features/actions";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { deleteAccountAction, updateConsentAction } from "../actions";
import { SettingsNav } from "../settings-nav";

export const metadata: Metadata = { title: "Privacy and data" };

export default async function PrivacySettingsPage() {
  const actor = await requireMember();
  const [profile, blocked] = await Promise.all([identity.getProfile(actor), community.listBlocked(actor)]);
  return (
    <>
      <PageHeader title="Profile and settings" />
      <SettingsNav current="privacy" />
      <div className="max-w-3xl space-y-10">
        <section aria-labelledby="consent">
          <SectionHeading id="consent">Your choices</SectionHeading>
          <ActionForm action={updateConsentAction} className="space-y-4">
            <Card className="space-y-4">
              <Checkbox name="marketingConsent" defaultChecked={profile.marketing_consent} label="Send me occasional AfterClass news and tips" hint="You will always get essential messages about your account, bookings and payments." />
              <Checkbox name="analyticsConsent" defaultChecked={profile.analytics_consent} label="Let AfterClass record how I found it" hint="Switching this off also deletes the campaign details stored with your account." />
            </Card>
            <SubmitButton pendingLabel="Saving…">Save choices</SubmitButton>
          </ActionForm>
        </section>

        <section aria-labelledby="export">
          <SectionHeading id="export">A copy of your data</SectionHeading>
          <Card>
            <p className="text-[0.9375rem]">
              Download what AfterClass holds about you: your profile, requests, proposals, bookings, community posts, messages you sent, reviews, support tickets and receipts, as a JSON file.
            </p>
            <div className="mt-4">
              <a href="/api/v1/me/export" download="afterclass-my-data.json" className="btn btn-secondary">
                Download my data
              </a>
            </div>
            <p className="mt-3 text-sm text-muted-ink">
              More about how your data is used in the{" "}
              <Link href="/privacy" className="link">
                Privacy Policy
              </Link>{" "}
              (draft).
            </p>
          </Card>
        </section>

        <section aria-labelledby="blocked">
          <SectionHeading id="blocked">People you have blocked</SectionHeading>
          {blocked.length === 0 ? (
            <p className="text-muted-ink">You have not blocked anyone. You can block someone from their community profile.</p>
          ) : (
            <ul className="space-y-2">
              {blocked.map((person) => (
                <li key={person.account_id} className="card flex items-center justify-between gap-3 p-3.5">
                  <span>
                    <span className="font-bold">{person.display_name}</span>
                    <span className="text-sm text-muted-ink"> · blocked {date(person.created_at)}</span>
                  </span>
                  <form action={blockAction}>
                    <input type="hidden" name="accountId" value={person.account_id} />
                    <input type="hidden" name="blocked" value="true" />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      Unblock
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="delete">
          <SectionHeading id="delete">Delete your account</SectionHeading>
          <Card className="border-danger-ink">
            <p className="text-[0.9375rem]">
              Deleting your account erases your profile, contact details, preferences and sign-ins straight away. Your posts stay but show as “Deleted member”. Records we must keep, such as completed bookings and receipts, are retained without anything that identifies you.
            </p>
            <p className="mt-2 text-[0.9375rem]">You cannot delete while a booking is in progress, a dispute is open, or earnings are waiting to be paid.</p>
            <div className="mt-4">
              <DialogButton label="Delete my account" title="Delete your account permanently?" variant="danger">
                <ActionForm action={deleteAccountAction} className="space-y-4">
                  <p className="text-muted-ink">This cannot be undone.</p>
                  <Field name="password" label="Your password" type="password" autoComplete="current-password" required />
                  <Field name="confirm" label="Type DELETE to confirm" required autoComplete="off" />
                  <TextArea name="reason" label="Anything you would like us to know?" rows={2} />
                  <SubmitButton variant="danger" pendingLabel="Deleting…">
                    Delete my account
                  </SubmitButton>
                </ActionForm>
              </DialogButton>
            </div>
          </Card>
        </section>
      </div>
    </>
  );
}
