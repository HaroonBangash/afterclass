import type { Metadata } from "next";
import { notifications } from "@afterclass/server";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/primitives";
import { requireMember } from "@/lib/session";
import { updateNotificationPreferencesAction } from "../actions";
import { SettingsNav } from "../settings-nav";

export const metadata: Metadata = { title: "Notification preferences" };

export default async function NotificationSettingsPage() {
  const actor = await requireMember();
  const preferences = await notifications.getNotificationPreferences(actor.accountId);
  return (
    <>
      <PageHeader title="Profile and settings" />
      <SettingsNav current="notifications" />
      <p className="mb-5 max-w-2xl text-muted-ink">
        Choose how you hear about each kind of activity. Emails and push messages never include private details: they tell you something happened and link you back here.
      </p>
      <ActionForm action={updateNotificationPreferencesAction}>
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[34rem] border-collapse text-left">
            <caption className="sr-only">Notification preferences by category and channel</caption>
            <thead>
              <tr className="border-b border-line">
                <th scope="col" className="px-4 py-3 text-sm font-bold text-muted-ink">
                  Category
                </th>
                {["In the app", "Email", "Phone push"].map((channel) => (
                  <th key={channel} scope="col" className="px-4 py-3 text-center text-sm font-bold text-muted-ink">
                    {channel}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {preferences.map((pref) => (
                <tr key={pref.category}>
                  <th scope="row" className="px-4 py-3.5 font-normal">
                    <span className="font-bold">{pref.label}</span>
                    <span className="block text-sm text-muted-ink">
                      {pref.description}
                      {pref.mandatory ? " Always on for your security." : ""}
                    </span>
                  </th>
                  {(["inApp", "email", "push"] as const).map((channel) => {
                    const locked = pref.mandatory && channel !== "push";
                    return (
                      <td key={channel} className="px-4 py-3.5 text-center">
                        <input
                          type="checkbox"
                          name={`${pref.category}.${channel}`}
                          defaultChecked={pref[channel]}
                          disabled={locked}
                          aria-label={`${pref.label}: ${channel === "inApp" ? "in the app" : channel === "email" ? "email" : "phone push"}`}
                          className="check"
                        />
                        {/* A disabled checkbox is not submitted, so send the fixed value explicitly. */}
                        {locked ? <input type="hidden" name={`${pref.category}.${channel}`} value="on" /> : null}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5">
          <SubmitButton pendingLabel="Saving…">Save preferences</SubmitButton>
        </div>
      </ActionForm>
    </>
  );
}
