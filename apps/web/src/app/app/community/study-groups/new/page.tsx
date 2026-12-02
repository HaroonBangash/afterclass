import type { Metadata } from "next";
import { SUBJECT_CATEGORIES } from "@afterclass/core";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { PageHeader } from "@/components/ui/primitives";
import { requireMember } from "@/lib/session";
import { createStudyGroupAction } from "../../actions";

export const metadata: Metadata = { title: "Start a study group" };

export default async function NewStudyGroupPage() {
  await requireMember();
  return (
    <div className="max-w-2xl">
      <PageHeader
        back={{ href: "/app/community/groups", label: "Communities and study groups" }}
        title="Start a study group"
        lede="A small group that practises together. You host it; anyone on AfterClass can find and join until it is full."
      />
      <ActionForm action={createStudyGroupAction} className="space-y-5">
        <Field name="name" label="Group name" required maxLength={80} placeholder="Stats revision circle" />
        <TextArea name="description" label="What will you do together?" required rows={4} maxLength={800} hint="Study groups are for learning together. Sharing or dividing up assessed work is not allowed." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Select
            name="subjectSlug"
            label="Subject"
            placeholder="Any subject"
            options={SUBJECT_CATEGORIES.flatMap((category) => category.subjects.map((subject) => ({ value: subject.slug, label: subject.name, group: category.name })))}
          />
          <Field name="capacity" label="Maximum members" type="number" min={2} max={50} required defaultValue={12} />
        </div>
        <Field name="meetingNote" label="When do you meet?" maxLength={200} placeholder="Thursdays 17:00, online" />
        <SubmitButton pendingLabel="Creating…">Create study group</SubmitButton>
      </ActionForm>
    </div>
  );
}
