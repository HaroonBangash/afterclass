import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_BUYER_FEE_BPS, DEFAULT_TALENT_FEE_BPS, SUBJECT_CATEGORIES } from "@afterclass/core";
import { Books, Chat, Smile, Spark, Sticker } from "@/components/brand/brand";
import { FeeExample, SectionTitle, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "For students",
  description:
    "A free student community and one-to-one help from verified experts. Post what you want to learn, compare proposals with the full price shown, and keep your work your own.",
  alternates: { canonical: "/students" },
};

const RATES = { talentFeeBps: DEFAULT_TALENT_FEE_BPS, buyerFeeBps: DEFAULT_BUYER_FEE_BPS };

export default function StudentsPage() {
  return (
    <>
      <header className="mx-auto grid max-w-content items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]">
        <div>
          <Sticker color="peach" tilt={-3}>
            For students
          </Sticker>
          <h1 className="mt-6 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.5rem]">
            Stuck is normal. Staying stuck is <span className="squiggle">optional.</span>
          </h1>
          <p className="mt-5 max-w-xl text-lg text-muted-ink sm:text-xl">
            Ask the room for free, or sit down with someone who teaches the thing you are wrestling with. Either way you leave understanding it yourself.
          </p>
          <div className="mt-7 flex flex-wrap gap-3.5">
            <ButtonLink href="/register">Create a free account</ButtonLink>
            <ButtonLink href="/explore" variant="secondary">
              Browse experts first
            </ButtonLink>
          </div>
        </div>
        <div aria-hidden className="relative mx-auto h-64 w-full max-w-sm">
          <div className="absolute left-2 top-2 -rotate-3 rounded-xl border-[1.5px] border-ink bg-lime p-5 shadow-sticker">
            <Books className="h-24 w-auto" />
          </div>
          <div className="absolute bottom-0 right-0 rotate-3 rounded-xl border-[1.5px] border-ink bg-blue p-5 shadow-sticker">
            <Chat className="h-20 w-auto" />
          </div>
          <Spark className="float-slow absolute right-10 top-0 h-12 w-12" fill="#3B2C7A" />
          <Smile className="absolute bottom-4 left-10 h-12 w-12 -rotate-12" />
        </div>
      </header>

      {/* Two ways to get help, deliberately unequal: community first. */}
      <Wrap as="section" className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border-[1.5px] border-ink bg-peach p-6 sm:p-8 lg:col-span-7">
          <p className="eyebrow">Free, always</p>
          <h2 className="mt-2 text-[1.75rem] font-bold leading-tight sm:text-[2rem]">Start with the community</h2>
          <p className="mt-3 max-w-lg text-lg">
            Subject communities for {SUBJECT_CATEGORIES.map((category) => category.name.toLowerCase()).join(", ")}, plus the Student Lounge for everything else. Join study groups, drop into office hours
            run by verified experts, and save the posts that helped.
          </p>
          <p className="mt-5">
            <Link href="/community" className="font-bold underline decoration-2 underline-offset-4 hover:no-underline">
              See the communities →
            </Link>
          </p>
        </div>
        <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-8 lg:col-span-5">
          <p className="eyebrow text-grape-deep">When you want one-to-one</p>
          <h2 className="mt-2 text-2xl font-bold leading-tight">Post a request, compare, choose</h2>
          <p className="mt-3 text-muted-ink">
            Tell us what you want to understand. Verified experts reply with a plan and a price, and you pick the one that fits. Or go straight to an expert or a ready-made session.
          </p>
          <p className="mt-5 flex flex-wrap gap-x-5 gap-y-2">
            <Link href="/explore" className="link">
              Find an expert
            </Link>
            <Link href="/services" className="link">
              Browse services
            </Link>
          </p>
        </div>
      </Wrap>

      <Wrap as="section" className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
        <div>
          <SectionTitle eyebrow="What a request looks like" title="Ask for the understanding, not the answer" />
          <p className="mt-4 text-muted-ink">The clearer you are about what you want to learn, the better the proposals you get. A good request says three things.</p>
          <ol className="mt-6 space-y-4">
            {[
              ["What you want to be able to do", "“Read regression output and explain what each number means.”"],
              ["Where you are now", "“I can run the analysis in SPSS but I do not understand the tables.”"],
              ["What your course allows", "“Tutoring and explanation are fine. I will do my own analysis and write-up.”"],
            ].map(([title, quote], index) => (
              <li key={title} className="grid grid-cols-[2.25rem_minmax(0,1fr)] gap-3">
                <span aria-hidden className="flex h-9 w-9 items-center justify-center rounded-md border-[1.5px] border-ink bg-lime font-display font-bold">
                  {index + 1}
                </span>
                <div>
                  <p className="font-bold">{title}</p>
                  <p className="text-muted-ink">{quote}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <div className="rounded-xl border-[1.5px] border-ink bg-band p-6 text-white sm:p-8">
          <h2 className="text-2xl font-bold">
            What we will not do, <span className="text-lime">and why that is good for you</span>
          </h2>
          <p className="mt-3 text-white/85">
            Nobody on AfterClass will write your assignment, sit your exam or invent your data. Requests like that are declined, and so are experts who offer it. It keeps you on the right side of your
            university&rsquo;s rules, and it means the help you pay for actually leaves you better at the subject.
          </p>
          <p className="mt-3 text-white/85">
            If you are not sure whether something is allowed, say so in your request. Our team will ask a question rather than guess, and it is always fine to check with your tutor or module handbook.
          </p>
          <p className="mt-5">
            <Link href="/academic-integrity" className="font-bold text-lime underline decoration-2 underline-offset-4 hover:no-underline">
              Academic Integrity Policy
            </Link>
          </p>
        </div>
      </Wrap>

      <section aria-labelledby="student-costs" className="border-y border-line bg-white">
        <Wrap className="grid items-center gap-10 py-14 lg:grid-cols-2">
          <div>
            <SectionTitle id="student-costs" eyebrow="What it costs" title="Free to join. Clear when you book." />
            <div className="mt-6">
              <TickList
                items={[
                  "Joining, the community, study groups and office hours cost nothing.",
                  "Posting a learning request is free, and so is receiving proposals.",
                  "Experts set their own prices. A 5% service fee is added and shown before you pay.",
                  "You are charged only when you accept a proposal and complete checkout.",
                  "Your expert is paid only after you confirm the session happened.",
                ]}
              />
            </div>
            <p className="mt-6">
              <Link href="/pricing" className="link">
                Pricing, fees and refunds in full
              </Link>
            </p>
          </div>
          <FeeExample baseMinor={5000} rates={RATES} sticker footnote="Proposed launch fees, before any applicable taxes. Payments run in a test mode until launch." />
        </Wrap>
      </section>

      <Wrap as="section" className="py-14 sm:py-16">
        <SectionTitle title="Your account, your call" lede="A few things you control from day one." />
        <dl className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ["Marketing is off unless you turn it on", "You still get the essential messages about your account and bookings."],
            ["Block and report", "Block anyone in the community or your inbox, and report anything that feels wrong."],
            ["See every device", "List where you are signed in and sign out of any of them."],
            ["Take your data with you", "Export what we hold about you from your settings."],
            ["Delete your account", "Erases your profile and contact details. Records we must keep, such as receipts, are kept without them."],
            ["Teach as well as learn", "The same account can apply to become a verified expert later."],
          ].map(([term, detail]) => (
            <div key={term}>
              <dt className="font-display text-lg font-bold">{term}</dt>
              <dd className="mt-1 text-muted-ink">{detail}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-10 flex flex-wrap gap-3">
          <ButtonLink href="/register">Join AfterClass free</ButtonLink>
          <ButtonLink href="/how-it-works" variant="quiet">
            See how it works →
          </ButtonLink>
        </div>
      </Wrap>
    </>
  );
}
