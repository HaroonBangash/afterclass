/**
 * Create or edit a service listing. Subjects are limited to the specialist's
 * verified skills, and every saved revision goes back to review before it is
 * public (CAT-01).
 */
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { saveListingAction } from "./actions";
import { EarningsPreview, WordingCheck } from "./form-parts";

export interface ListingFormValues {
  listingId?: string;
  subjectSlug?: string;
  title?: string;
  description?: string;
  outcomes?: string;
  format?: string;
  sessionMinutes?: number;
  price?: string;
  cancellationTerms?: string | null;
}

export function ListingForm({
  values,
  subjects,
  rates,
}: {
  values?: ListingFormValues;
  subjects: Array<{ slug: string; name: string; category: string }>;
  rates: { talentFeeBps: number; buyerFeeBps: number; taxBps: number };
}) {
  return (
    <ActionForm action={saveListingAction} className="space-y-5">
      {values?.listingId ? <input type="hidden" name="listingId" value={values.listingId} /> : null}
      <Select
        name="subjectSlug"
        label="Subject"
        required
        placeholder="Choose one of your verified skills"
        defaultValue={values?.subjectSlug}
        options={subjects.map((subject) => ({ value: subject.slug, label: subject.name, group: subject.category }))}
        hint="You can only list services in subjects our team has verified on your profile."
      />
      <Field name="title" label="Title" required maxLength={120} defaultValue={values?.title} placeholder="e.g. SPSS from scratch: your first analysis" />
      <TextArea
        name="description"
        label="What happens in the session"
        required
        rows={5}
        maxLength={2000}
        defaultValue={values?.description}
        hint="At least 60 characters. What you cover, how you teach it and what the learner does themselves."
      />
      <TextArea name="outcomes" label="What the learner will be able to do afterwards" required rows={3} maxLength={1000} defaultValue={values?.outcomes} hint="Skills and understanding, never grades or results." />
      <WordingCheck fields={["title", "description", "outcomes"]} context="listing" />
      <div className="grid gap-5 sm:grid-cols-3">
        <Select
          name="format"
          label="Format"
          required
          defaultValue={values?.format ?? "one_to_one"}
          options={[
            { value: "one_to_one", label: "One to one" },
            { value: "small_group", label: "Small group" },
          ]}
        />
        <Select
          name="sessionMinutes"
          label="Session length"
          required
          defaultValue={String(values?.sessionMinutes ?? 60)}
          options={[30, 45, 60, 90, 120, 180].map((value) => ({ value: String(value), label: `${value} minutes` }))}
        />
        <Field name="price" label="Price" required prefix="£" inputMode="decimal" defaultValue={values?.price ?? ""} />
      </div>
      <EarningsPreview rates={rates} buyerLabel="A student" />
      <TextArea name="cancellationTerms" label="Rescheduling and cancellation" rows={2} maxLength={600} defaultValue={values?.cancellationTerms ?? ""} hint="Anything you want learners to know. The AfterClass cancellation policy still applies." />
      <SubmitButton pendingLabel="Saving…">{values?.listingId ? "Save and send for review" : "Send for review"}</SubmitButton>
      <p className="text-sm text-muted-ink">A person on our team reviews each listing, and each later change, before learners can see it.</p>
    </ActionForm>
  );
}
