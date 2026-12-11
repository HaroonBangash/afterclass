import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { SUBJECT_CATEGORIES } from "@afterclass/core";
import { community } from "@afterclass/server";
import { Chat, Smile, Spark, Sticker, Together } from "@/components/brand/brand";
import { SectionTitle, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { pluralise } from "@/lib/format";

export const metadata: Metadata = {
  title: "Community — find your people",
  description:
    "A free, moderated student community: the Student Lounge, subject communities, peer study groups and office hours with verified experts. No purchase needed, ever.",
  alternates: { canonical: "/community" },
};

const ACCENT: Record<string, string> = { peach: "bg-peach", lime: "bg-lime", blue: "bg-blue", lavender: "bg-lavender", grape: "bg-grape text-white" };

export default function CommunityPage() {
  return (
    <>
      <header className="border-b-[1.5px] border-ink bg-peach">
        <div className="mx-auto grid max-w-content items-center gap-8 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div>
            <p className="eyebrow">AfterClass Community</p>
            <h1 className="mt-3 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.5rem]">A common room that is always open</h1>
            <p className="mt-5 max-w-xl text-lg sm:text-xl">
              Ask the question you were too tired to ask in the lecture. Share the small win. Find three other people revising the same thing. It is free, and it stays free.
            </p>
            <div className="mt-7 flex flex-wrap gap-3.5">
              <ButtonLink href="/register">Join the community</ButtonLink>
              <ButtonLink href="/community-guidelines" variant="secondary">
                Read the guidelines
              </ButtonLink>
            </div>
          </div>
          <div aria-hidden className="relative mx-auto hidden h-56 w-72 lg:block">
            <Chat className="absolute left-0 top-0 h-36 w-auto -rotate-6" />
            <Together className="absolute bottom-0 right-0 h-24 w-auto rotate-6" />
            <Spark className="float-slow absolute right-6 top-2 h-12 w-12" />
            <Sticker color="white" tilt={-8} className="absolute bottom-6 left-0">
              No question too basic
            </Sticker>
          </div>
        </div>
      </header>

      <Wrap as="section" className="py-14 sm:py-16">
        <SectionTitle eyebrow="Where to start" title="Four launch communities" lede="We are starting small on purpose, so that each space can be looked after properly." />
        <Suspense fallback={<GroupsFallback />}>
          <Groups />
        </Suspense>
        <p className="mt-4 text-sm text-muted-ink">Member and post counts are live. Posts themselves are visible to signed-in members only.</p>
      </Wrap>

      <section aria-labelledby="ways" className="border-y border-line bg-white">
        <Wrap className="py-14 sm:py-16">
          <SectionTitle id="ways" title="More than a feed" />
          <div className="mt-8 grid gap-x-10 gap-y-9 md:grid-cols-2">
            {[
              {
                tone: "bg-lime",
                title: "Questions and answers",
                detail: "Post a question in a subject community. Replies thread underneath, and you can mark the ones that actually helped so the next person finds them faster.",
              },
              {
                tone: "bg-blue",
                title: "Study groups",
                detail: "Start a small group for your module or your revision goal, set a size limit and a regular time, and keep its posts private to members.",
              },
              {
                tone: "bg-lavender",
                title: "Office hours with experts",
                detail: "Verified experts host free open sessions in subject communities. Say you are coming to see the meeting link; bring the thing you are stuck on.",
              },
              {
                tone: "bg-peach",
                title: "Resources and small wins",
                detail: "Share a guide that helped, a checklist you made, or the moment something finally clicked. You can save posts to come back to before an exam.",
              },
            ].map((item, index) => (
              <div key={item.title} className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4">
                <span aria-hidden className={`h-12 w-12 rounded-md border-[1.5px] border-ink ${item.tone} ${index % 2 ? "rotate-6" : "-rotate-6"}`} />
                <div>
                  <h3 className="text-xl font-bold">{item.title}</h3>
                  <p className="mt-1.5 text-muted-ink">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </Wrap>
      </section>

      <Wrap as="section" className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
        <div>
          <SectionTitle eyebrow="Our promises" title="What this community will not become" />
          <div className="mt-6">
            <TickList
              items={[
                <>
                  <strong>Free without a catch.</strong> You never need to book a session to take part, and nobody is nudged to.
                </>,
                <>
                  <strong>Moderated by people.</strong> Reports go to a human moderator. Decisions come with a reason and can be appealed.
                </>,
                <>
                  <strong>No follower counts, streaks or leaderboards.</strong> Nothing here is designed to keep you scrolling.
                </>,
                <>
                  <strong>No manufactured activity.</strong> We do not seed fake posts, fake members or fake praise.
                </>,
                <>
                  <strong>Yours to control.</strong> Block anyone, report anything, and delete your own posts whenever you like.
                </>,
              ]}
            />
          </div>
        </div>
        <div className="rounded-xl border-[1.5px] border-ink bg-band p-6 text-white sm:p-8">
          <Smile className="h-12 w-12" />
          <h2 className="mt-4 text-2xl font-bold">Keeping it a good place to be</h2>
          <p className="mt-3 text-white/85">
            Posts that ask someone to do assessed work, trade exam answers, harass another member, share private details or move payments off the platform are held or removed. That applies to
            everyone, experts and partners included.
          </p>
          <p className="mt-3 text-white/85">You need to be 18 or over, with a confirmed email address, to post.</p>
          <div className="mt-6">
            <ButtonLink href="/register" variant="lime">
              Create a free account
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}

function GroupsFallback() {
  return (
    <div aria-busy="true" className="mt-8 grid gap-4 md:grid-cols-3">
      <span className="sr-only">Loading communities…</span>
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className={`skeleton h-36 ${index === 0 ? "md:col-span-3" : ""}`} />
      ))}
    </div>
  );
}

async function Groups() {
  await connection();
  const groups = await community.listGroups(null);
  if (groups.length === 0) {
    // The reference communities are always present after migration; this is only a safety net.
    return (
      <ul className="mt-8 grid gap-4 md:grid-cols-2">
        {["Student Lounge", ...SUBJECT_CATEGORIES.map((category) => category.name)].map((name) => (
          <li key={name} className="rounded-xl border-[1.5px] border-ink bg-white p-6 font-display text-xl font-bold">
            {name}
          </li>
        ))}
      </ul>
    );
  }
  return (
    <ul className="mt-8 grid gap-4 md:grid-cols-3">
      {groups.map((group, index) => (
        <li key={group.id} className={`rounded-xl border-[1.5px] border-ink p-6 sm:p-7 ${ACCENT[group.accent] ?? "bg-white"} ${index === 0 ? "md:col-span-3" : ""}`}>
          <p className="eyebrow">{group.kind === "lounge" ? "Open to everyone" : "Subject community"}</p>
          <h3 className="mt-2 text-2xl font-bold">{group.name}</h3>
          <p className="mt-2 max-w-2xl">{group.description}</p>
          <p className="mt-4 text-sm font-bold">
            {pluralise(group.member_count, "member")} · {pluralise(group.post_count, "post")}
          </p>
        </li>
      ))}
    </ul>
  );
}
