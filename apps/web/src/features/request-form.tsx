"use client";

/**
 * The learning-request form, shared by students and partner coordinators.
 * It shows what AfterClass can and cannot help with next to the form, and
 * gives a gentle, immediate hint if the wording looks like a request for
 * prohibited help — the same screening the moderator will see. The hint
 * never blocks submission: a person reviews every request.
 */
import { useState } from "react";
import { PERMITTED_SUPPORT, PROHIBITED_SUPPORT, STUDY_LEVELS, SUBJECT_CATEGORIES, screenText, type ScreeningResult } from "@afterclass/core";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea, useFormState } from "@/components/ui/form";
import type { FormAction } from "@/lib/action-state";

export interface RequestFormValues {
  requestId?: string;
  subjectSlug?: string;
  title?: string;
  learningGoal?: string;
  level?: string;
  institutionalRules?: string;
  preferredTimes?: string;
  timezone?: string;
  budget?: string;
  sessionCount?: number;
  learnerRefId?: string;
}

export interface RequestFormProps {
  action: FormAction;
  values?: RequestFormValues;
  defaultTimezone: string;
  /** Partner workspace: the organisation and its usable learner references. */
  org?: { id: string; learners: Array<{ id: string; pseudonym: string; label: string | null }> };
  /** Direct request to one specialist, or from a service listing. */
  direct?: { talentId?: string; listingId?: string; talentName: string; subjectSlug?: string; lockSubject?: boolean };
  submitLabel?: string;
  editing?: boolean;
}

const SUBJECT_OPTIONS = SUBJECT_CATEGORIES.flatMap((category) => category.subjects.map((subject) => ({ value: subject.slug, label: subject.name, group: category.name })));

function IntegrityHint({ initial }: { initial: string }) {
  const state = useFormState();
  const [text, setText] = useState(state.values?.learningGoal ?? initial);
  const result: ScreeningResult = screenText("request", text);
  return (
    <div>
      <TextAreaWatcher onChange={setText} />
      {result.verdict !== "clear" ? (
        <div role="status" className="mt-3 rounded-lg border border-[#F2D08A] bg-warning-soft px-4 py-3 text-warning-ink">
          <p className="font-bold">{result.verdict === "likely_prohibited" ? "This reads like something we cannot help with" : "A quick check before you send this"}</p>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
            {result.flags.map((flag) => (
              <li key={flag.rule}>{flag.guidance}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm">You can still send it: a person on our team reviews every request. Describing what you want to <em>understand</em> usually helps.</p>
        </div>
      ) : null}
    </div>
  );
}

/** Listens to the learning-goal textarea in the same form without taking control of it. */
function TextAreaWatcher({ onChange }: { onChange: (value: string) => void }) {
  return (
    <span
      hidden
      ref={(node) => {
        const form = node?.closest("form");
        const textarea = form?.querySelector<HTMLTextAreaElement>('textarea[name="learningGoal"]');
        if (!textarea) return;
        const listener = () => onChange(textarea.value);
        textarea.addEventListener("input", listener);
        return () => textarea.removeEventListener("input", listener);
      }}
    />
  );
}

export function RequestForm({ action, values, defaultTimezone, org, direct, submitLabel, editing }: RequestFormProps) {
  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <ActionForm action={action} className="space-y-6">
        {values?.requestId ? <input type="hidden" name="requestId" value={values.requestId} /> : null}
        {org ? <input type="hidden" name="orgId" value={org.id} /> : null}
        {direct?.talentId ? <input type="hidden" name="directTalentId" value={direct.talentId} /> : null}
        {direct?.listingId ? <input type="hidden" name="listingId" value={direct.listingId} /> : null}

        {direct ? (
          <div className="rounded-lg border-[1.5px] border-ink bg-lavender px-4 py-3">
            <p className="font-bold">Direct request to {direct.talentName}</p>
            <p className="text-sm">Only {direct.talentName.split(" ")[0]} will be invited to propose. It is reviewed in the same way as every other request.</p>
          </div>
        ) : null}

        {org ? (
          <Select
            name="learnerRefId"
            label="Authorised learner"
            required
            placeholder={org.learners.length ? "Choose a learner reference" : "No usable learner references yet"}
            options={org.learners.map((learner) => ({ value: learner.id, label: learner.label ? `${learner.pseudonym} · ${learner.label}` : learner.pseudonym }))}
            defaultValue={values?.learnerRefId}
            hint="Specialists never see who this is. They see the learning need only."
          />
        ) : null}

        {direct?.lockSubject && direct.subjectSlug ? (
          <input type="hidden" name="subjectSlug" value={direct.subjectSlug} />
        ) : (
          <Select name="subjectSlug" label="Subject" required placeholder="Choose a subject" options={SUBJECT_OPTIONS} defaultValue={values?.subjectSlug ?? direct?.subjectSlug} />
        )}

        <Field name="title" label="What do you want to learn?" required maxLength={120} defaultValue={values?.title} placeholder="e.g. Understand multiple regression output in SPSS" hint="One line, as you would say it to a friend." />

        <div>
          <TextArea
            name="learningGoal"
            label="Tell us more"
            required
            rows={6}
            maxLength={3000}
            defaultValue={values?.learningGoal}
            hint="What you understand so far, where you get stuck and what you would like to be able to do afterwards."
          />
          <IntegrityHint initial={values?.learningGoal ?? ""} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <Select name="level" label="Level" required options={STUDY_LEVELS.map((level) => ({ value: level.value, label: level.label }))} defaultValue={values?.level ?? "undergraduate"} />
          <Field name="sessionCount" label="Number of sessions" type="number" min={1} max={20} required defaultValue={values?.sessionCount ?? 1} />
        </div>

        <TextArea
          name="institutionalRules"
          label="What does your course allow?"
          required
          rows={3}
          maxLength={1000}
          defaultValue={values?.institutionalRules}
          hint="For example: “Tutoring and explanation are fine. I will do my own work.” If you are unsure, say so and we will ask."
        />

        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="preferredTimes" label="When suits you?" required maxLength={300} defaultValue={values?.preferredTimes} placeholder="Weekday evenings after 6pm" />
          <Field name="timezone" label="Your time zone" required defaultValue={values?.timezone ?? defaultTimezone} hint="For example Europe/London." />
        </div>

        <Field name="budget" label="Budget for this request" required prefix="£" inputMode="decimal" defaultValue={values?.budget ?? "50"} hint="A guide for specialists. They propose their own price and you see the full cost, fees included, before you choose." />

        <div className="rounded-lg bg-grape-wash p-4">
          <Checkbox
            name="integrityAck"
            label="This is for learning support. I am not asking for assessed work to be completed, for help during an exam, or for anything my institution does not allow."
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton name="intent" value="submit" pendingLabel="Sending…">
            {submitLabel ?? (editing ? "Save and send for review" : "Send for review")}
          </SubmitButton>
          {!editing ? (
            <SubmitButton name="intent" value="draft" variant="secondary" pendingLabel="Saving…">
              Save as draft
            </SubmitButton>
          ) : null}
        </div>
        <p className="text-sm text-muted-ink">A person on our team reviews every request before any specialist sees it. Most are checked within one working day; we cannot promise a time.</p>
      </ActionForm>

      <aside className="space-y-4 lg:pt-1">
        <div className="rounded-lg border-[1.5px] border-ink bg-lime-soft p-4">
          <h2 className="font-display font-bold">We can help with</h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {PERMITTED_SUPPORT.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden className="font-bold text-success-ink">
                  ✓
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
        <div className="rounded-lg border-[1.5px] border-ink bg-peach-soft p-4">
          <h2 className="font-display font-bold">We never do</h2>
          <ul className="mt-2 space-y-1.5 text-sm">
            {PROHIBITED_SUPPORT.map((item) => (
              <li key={item} className="flex gap-2">
                <span aria-hidden className="font-bold text-danger-ink">
                  ✕
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
