import type { Metadata } from "next";
import Link from "next/link";
import { community } from "@afterclass/server";
import { ActionForm, Checkbox, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { createPostAction } from "@/features/actions";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Start a discussion" };

export default async function NewPostPage({ searchParams }: PageProps<"/app/community/new">) {
  const actor = await requireMember();
  const preselected = param((await searchParams).group);
  const [groups, mine] = await Promise.all([community.listGroups(actor), community.listGroups(actor, { kind: "study_group", mine: true })]);
  const options = [
    ...groups.map((group) => ({ value: group.slug, label: group.name, group: "Communities" })),
    ...mine.map((group) => ({ value: group.slug, label: group.name, group: "Your study groups" })),
  ];
  return (
    <>
      <PageHeader back={{ href: "/app/community", label: "Community" }} title="Start a discussion" lede="Ask what you are stuck on, share something useful, or celebrate a small win." />
      {!actor.emailVerified ? (
        <Notice tone="warning" className="mb-6">
          Confirm your email address first: posting is open to verified members.
        </Notice>
      ) : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <ActionForm action={createPostAction} className="space-y-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <Select name="groupSlug" label="Where" required options={options} defaultValue={options.some((o) => o.value === preselected) ? preselected : "student-lounge"} />
            <Select
              name="kind"
              label="Type"
              required
              defaultValue="discussion"
              options={[
                { value: "discussion", label: "Discussion" },
                { value: "question", label: "Question" },
                { value: "resource", label: "Resource to share" },
                { value: "win", label: "Small win" },
              ]}
            />
          </div>
          <Field name="title" label="Title" required maxLength={140} placeholder="What does a p-value actually tell me?" />
          <TextArea name="body" label="Your post" required rows={7} maxLength={6000} hint="Say what you have tried or what you already understand. It helps people give you a useful answer." />
          <Field name="linkUrl" label="Link" type="url" placeholder="https://…" hint="For sharing a resource. Only link to material you are allowed to share." />
          <div className="rounded-lg bg-grape-wash p-4">
            <Checkbox
              name="rulesAck"
              label={
                <>
                  My post follows the{" "}
                  <Link href="/community-guidelines" className="link" target="_blank">
                    Community Guidelines
                  </Link>
                  : no private information, no restricted course materials, and no requests for or offers of assessed work.
                </>
              }
            />
          </div>
          <SubmitButton pendingLabel="Posting…">Post</SubmitButton>
        </ActionForm>
        <aside className="h-fit rounded-lg border-[1.5px] border-ink bg-lime-soft p-5">
          <h2 className="font-display font-bold">Posts that get good answers</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm">
            <li>Ask about the idea, not the answer to a set question.</li>
            <li>Show where your understanding stops.</li>
            <li>Use your own example or a practice one.</li>
            <li>Come back and say what helped.</li>
          </ul>
        </aside>
      </div>
    </>
  );
}
