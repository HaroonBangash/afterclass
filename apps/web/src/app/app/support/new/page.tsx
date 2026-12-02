import type { Metadata } from "next";
import { SUPPORT_CATEGORIES, SUPPORT_CATEGORY_VALUES } from "@afterclass/core";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { createTicketAction } from "@/features/actions";
import { isUuid, param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Contact support" };

export default async function NewTicketPage({ searchParams }: PageProps<"/app/support/new">) {
  const actor = await requireMember();
  const query = await searchParams;
  const bookingId = param(query.booking);
  const orgId = param(query.org);
  const category = param(query.category);
  return (
    <div className="max-w-2xl">
      <PageHeader back={{ href: "/app/support", label: "Help and support" }} title="Contact support" lede="Tell us what happened and we will reply here and by email." />
      <Notice tone="info" className="mb-6">
        If you or someone else is in immediate danger, contact your local emergency services first.
      </Notice>
      <ActionForm action={createTicketAction} className="space-y-5">
        {isUuid(bookingId) ? <input type="hidden" name="bookingId" value={bookingId} /> : null}
        {isUuid(orgId) && actor.memberships.some((m) => m.orgId === orgId) ? <input type="hidden" name="orgId" value={orgId} /> : null}
        <Select
          name="category"
          label="What is it about?"
          required
          placeholder="Choose a topic"
          defaultValue={SUPPORT_CATEGORY_VALUES.includes(category as never) ? category : isUuid(bookingId) ? "booking" : undefined}
          options={SUPPORT_CATEGORIES.map((item) => ({ value: item.value, label: item.label }))}
        />
        <Field name="subject" label="Subject" required maxLength={140} defaultValue={param(query.subject)} />
        <TextArea name="body" label="How can we help?" required rows={7} maxLength={4000} hint="Please do not include passwords or card details. We will never ask for them." />
        {isUuid(bookingId) ? <p className="text-sm text-muted-ink">This request will be linked to the booking you came from.</p> : null}
        <SubmitButton pendingLabel="Sending…">Send to support</SubmitButton>
      </ActionForm>
    </div>
  );
}
