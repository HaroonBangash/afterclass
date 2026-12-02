import type { Metadata } from "next";
import { admin } from "@afterclass/server";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { updateSettingAction } from "../actions";

export const metadata: Metadata = { title: "Settings" };

const CHOICES: Record<string, Array<{ value: string; label: string }>> = {
  "marketplace.proposal_moderation": [
    { value: "manual", label: "Manual — every proposal is reviewed" },
    { value: "auto_when_clear", label: "Automatic when screening finds nothing" },
  ],
  "payments.payout_release": [
    { value: "manual", label: "Manual — finance releases each payout" },
    { value: "auto", label: "Automatic — the worker releases eligible payouts" },
  ],
  "payments.currency": [{ value: "GBP", label: "GBP (only supported currency)" }],
};

const GROUPS: Array<{ title: string; prefix: string }> = [
  { title: "Marketplace", prefix: "marketplace." },
  { title: "Bookings and cancellations", prefix: "booking." },
  { title: "Payments", prefix: "payments." },
  { title: "Community", prefix: "community." },
];

export default async function SettingsPage() {
  const actor = await requireStaff("settings.manage");
  const settings = await admin.listSettings(actor);

  return (
    <>
      <PageHeader title="Settings" lede="Operational rules the platform applies. Each change needs a reason and is recorded in the audit log with the old and new value." />
      <Notice tone="warning" className="mb-6" title="Policy placeholders">
        Cancellation and refund values are proposals pending founder and legal sign-off. Changing them changes what members are told and what finance is recommended.
      </Notice>
      <div className="space-y-8">
        {GROUPS.map((group) => (
          <section key={group.prefix} aria-labelledby={`group-${group.prefix}`}>
            <h2 id={`group-${group.prefix}`} className="mb-3.5 text-xl font-bold">
              {group.title}
            </h2>
            <ul className="space-y-3">
              {settings
                .filter((setting) => setting.key.startsWith(group.prefix))
                .map((setting) => (
                  <li key={setting.key} className="card p-5">
                    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                      <div>
                        <h3 className="font-display text-lg font-bold">{setting.label}</h3>
                        <p className="mt-1 text-[0.9375rem] text-muted-ink">{setting.help}</p>
                        <p className="mt-2 text-sm text-muted-ink">
                          <code>{setting.key}</code> · default {String(setting.defaultValue)}
                          {setting.updatedAt ? ` · last changed ${dateTime(setting.updatedAt)}${setting.updatedBy ? ` by ${setting.updatedBy}` : ""}` : ""}
                        </p>
                      </div>
                      <ActionForm action={updateSettingAction} className="grid gap-3 sm:grid-cols-2">
                        <input type="hidden" name="key" value={setting.key} />
                        {typeof setting.defaultValue === "boolean" ? (
                          <Select name="value" label="Value" required defaultValue={String(setting.value)} options={[{ value: "true", label: "On" }, { value: "false", label: "Off" }]} />
                        ) : CHOICES[setting.key] ? (
                          <Select name="value" label="Value" required defaultValue={String(setting.value)} options={CHOICES[setting.key]!} />
                        ) : (
                          <Field name="value" label="Value" type="number" required defaultValue={String(setting.value)} />
                        )}
                        <TextArea name="reason" label="Reason for the change" rows={2} required />
                        <div className="sm:col-span-2">
                          <SubmitButton variant="secondary" size="sm" pendingLabel="Saving…">
                            Save
                          </SubmitButton>
                        </div>
                      </ActionForm>
                    </div>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
