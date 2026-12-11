import type { Metadata } from "next";
import Link from "next/link";
import { PERMITTED_SUPPORT, PROHIBITED_SUPPORT } from "@afterclass/core";
import { Arrow, Idea, Sticker } from "@/components/brand/brand";
import { PageIntro, SectionTitle, Step, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "How AfterClass works",
  description:
    "The whole journey in plain language: posting a learning request, human review, comparing proposals, paying safely, the session, confirming completion, disputes and reviews — for students, experts and partners.",
  alternates: { canonical: "/how-it-works" },
};

const LIFECYCLE: Array<{ title: string; who: string; detail: string }> = [
  { title: "A request is written", who: "Student or partner", detail: "You say what you want to learn, your level, when you are free, your budget and what your course or institution allows. You confirm it is learning support, not work to be done for you." },
  { title: "It goes to review", who: "AfterClass moderator", detail: "A person reads it. Automated screening highlights wording that looks like a request for assessed work, but it never approves or rejects anything by itself." },
  { title: "Approved requests open", who: "AfterClass", detail: "Experts with a verified skill in that subject can now see it — without your name, email or organisation. Unclear requests come back to you with a question; prohibited ones are declined with a reason." },
  { title: "Experts propose", who: "Verified experts", detail: "Several experts can each send one proposal: how they would teach it, how many sessions, how long, when, and their price. Proposals are checked too." },
  { title: "You compare", who: "Student or partner", detail: "Proposals sit side by side with the full price for each, service fee included. You can message an expert to ask a question before deciding." },
  { title: "You choose one", who: "Student or partner", detail: "Selecting a proposal freezes its scope and price. Nobody can change either afterwards without starting again." },
  { title: "A booking is created", who: "AfterClass", detail: "Exactly one booking per request. If two people on a team press the button at the same moment, only one booking is made." },
  { title: "Payment is confirmed", who: "Payment provider", detail: "You pay on the provider's checkout page. The booking is confirmed only when the provider tells us, with a signed message, that the payment succeeded. The other proposals close at that point." },
  { title: "The session happens", who: "You and your expert", detail: "One of you suggests a time and the other accepts. You meet online. The expert teaches; you do the work. Afterwards the expert records what was covered." },
  { title: "You confirm, or raise a problem", who: "Student or partner", detail: "If it went ahead as agreed, confirm it. If not, say so from the booking page. If we hear nothing, a member of staff reviews it — a timer never closes a booking by itself." },
  { title: "Money is released or refunded", who: "AfterClass finance", detail: "After confirmation the expert's earnings become payable. If a problem is open, the payout is paused until a person on our finance team decides: release, part refund or full refund." },
  { title: "Everyone gets a record", who: "AfterClass", detail: "Students get a receipt, organisations an invoice, experts a statement, and refunds a credit note. The booking keeps a history of every status change." },
  { title: "Reviews, if you want", who: "Both sides", detail: "Only people in a completed, paid booking can review it, once each. That is the only way a review appears on a profile." },
];

export default function HowItWorksPage() {
  return (
    <>
      <PageIntro
        eyebrow="How it works"
        title={
          <>
            Simple on the surface, <span className="squiggle">careful</span> underneath
          </>
        }
        lede="AfterClass is a managed marketplace: people check the things that matter. Here is what happens at each step, and who does it."
        art={
          <div className="relative">
            <Idea className="h-40 w-auto" />
            <Sticker color="blue" tilt={-6} className="absolute -left-16 bottom-0">
              A person checks it
            </Sticker>
          </div>
        }
        actions={
          <>
            <ButtonLink href="/register">Post a learning request</ButtonLink>
            <ButtonLink href="/explore" variant="secondary">
              Browse experts
            </ButtonLink>
          </>
        }
      />

      {/* Three journeys */}
      <Wrap as="section" className="pb-6">
        <nav aria-label="Jump to a journey" className="flex flex-wrap gap-2.5">
          {[
            ["#students", "I am a student"],
            ["#talent", "I want to teach"],
            ["#partners", "I represent a business"],
            ["#lifecycle", "The full 13 steps"],
          ].map(([href, label]) => (
            <a key={href} href={href} className="btn btn-secondary btn-sm">
              {label}
            </a>
          ))}
        </nav>
      </Wrap>

      <Wrap as="section" className="grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div id="students" className="scroll-mt-24">
          <p className="eyebrow text-grape-deep">For students</p>
          <h2 className="mt-3 text-[1.75rem] font-bold sm:text-[2.25rem]">Get unstuck in five steps</h2>
          <p className="mt-3 text-muted-ink">The community is open to you the whole time, whether or not you ever book.</p>
          <Arrow className="mt-6 hidden h-14 w-auto lg:block" />
        </div>
        <ol className="space-y-7">
          <Step number={1} title="Join and confirm your email" tone="bg-lime">
            Free, for adults aged 18 and over. Say hello in the Student Lounge while you are there.
          </Step>
          <Step number={2} title="Post a learning request, or pick an expert" tone="bg-peach">
            Describe what you want to understand. You can post it to all matching experts, or send it straight to one whose profile you like.
          </Step>
          <Step number={3} title="A person on our team reviews it" tone="bg-blue">
            We do not promise a turnaround time, but every request is read by a person. You are told whether it is open, needs a clarification or cannot go ahead, and why.
          </Step>
          <Step number={4} title="Compare proposals and pay the one you choose" tone="bg-lavender">
            The price you see includes the 5% service fee. Payment is taken by the payment provider, not stored by us.
          </Step>
          <Step number={5} title="Learn, confirm, and rebook if it helped" tone="bg-lime">
            Agree a time, meet online, then confirm the session. Leave a review if you would like to.
          </Step>
        </ol>
      </Wrap>

      <section className="border-y border-line bg-white">
        <Wrap className="grid gap-10 py-14 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
          <ol className="order-2 space-y-7 lg:order-1">
            <Step number={1} title="Apply with your profile and evidence" tone="bg-lavender">
              Your subjects, qualifications, teaching experience, rate and availability, plus evidence we can check. It stays private to our verification team.
            </Step>
            <Step number={2} title="A verifier decides" tone="bg-lime">
              Approve, ask for more, or decline with a reason. Registering never makes anyone &ldquo;verified&rdquo;, and only the skills your evidence supports are shown.
            </Step>
            <Step number={3} title="See requests that match your verified skills" tone="bg-blue">
              You see the learning need, not the learner&rsquo;s identity. Send one proposal per request; there is no charge to propose.
            </Step>
            <Step number={4} title="Teach, then record the session" tone="bg-peach">
              Once the buyer has paid, agree a time, deliver the session and write a short summary of what you covered.
            </Step>
            <Step number={5} title="Get paid after confirmation" tone="bg-lavender">
              You keep 80% of your price. Earnings become payable when the buyer confirms and are paid out through the payment provider.
            </Step>
          </ol>
          <div id="talent" className="order-1 scroll-mt-24 lg:order-2">
            <p className="eyebrow text-grape-deep">For talent</p>
            <h2 className="mt-3 text-[1.75rem] font-bold sm:text-[2.25rem]">Verified first, then visible</h2>
            <p className="mt-3 text-muted-ink">For tutors, graduates, lecturers and practitioners who want to teach, not to do other people&rsquo;s work.</p>
            <div className="mt-6">
              <ButtonLink href="/talent" variant="secondary">
                More for talent
              </ButtonLink>
            </div>
          </div>
        </Wrap>
      </section>

      <Wrap as="section" className="grid gap-10 py-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div id="partners" className="scroll-mt-24">
          <p className="eyebrow text-grape-deep">For business partners</p>
          <h2 className="mt-3 text-[1.75rem] font-bold sm:text-[2.25rem]">Arrange support for your own learners</h2>
          <p className="mt-3 text-muted-ink">
            Tutoring agencies, language schools, consultancies and training providers buy specialist sessions for learners who have authorised it. Your customer relationship and your pricing stay yours.
          </p>
          <div className="mt-6">
            <ButtonLink href="/partners" variant="secondary">
              More for partners
            </ButtonLink>
          </div>
        </div>
        <ol className="space-y-7">
          <Step number={1} title="Apply as an organisation" tone="bg-blue">
            Legal name, what you actually offer, and how your learners agree to outside tutors. We verify the business before it can post or pay.
          </Step>
          <Step number={2} title="Invite your team" tone="bg-lime">
            Owners invite coordinators, billing contacts and read-only viewers. Each role sees only what it needs.
          </Step>
          <Step number={3} title="Record a learner reference" tone="bg-peach">
            A pseudonym such as AC-L001 with the authority you hold, its limits and what may be shared. No names or documents. Without current authority, a request cannot be made.
          </Step>
          <Step number={4} title="Request, compare, select and pay" tone="bg-lavender">
            The same reviewed marketplace as students use, paid by the organisation, with an organisation invoice for the platform amount only.
          </Step>
          <Step number={5} title="Coordinate, confirm and repeat" tone="bg-blue">
            Agree session times, confirm delivery, and keep a list of preferred experts for next time.
          </Step>
        </ol>
      </Wrap>

      {/* The lifecycle */}
      <section aria-labelledby="lifecycle" className="scroll-mt-24 bg-band text-white" id="lifecycle-section">
        <Wrap className="py-14 sm:py-20">
          <div className="max-w-2xl">
            <p className="eyebrow text-lime">The marketplace, step by step</p>
            <h2 id="lifecycle" className="mt-3 scroll-mt-24 text-[1.75rem] font-bold sm:text-[2.5rem]">
              Thirteen steps from request to review
            </h2>
            <p className="mt-3 text-lg text-white/85">Every state change is checked on our servers and recorded with who made it and when.</p>
          </div>
          <ol className="mt-10 grid gap-x-10 gap-y-7 md:grid-cols-2">
            {LIFECYCLE.map((step, index) => (
              <li key={step.title} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-4 border-t border-white/20 pt-5">
                <span aria-hidden className="font-display text-3xl font-bold text-lime">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{step.title}</h3>
                  <p className="mt-0.5 text-sm font-semibold text-peach">{step.who}</p>
                  <p className="mt-2 text-white/85">{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Wrap>
      </section>

      {/* Moderation */}
      <Wrap as="section" className="grid gap-10 py-14 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <SectionTitle eyebrow="Review and moderation" title="What “a person checks it” means" />
          <p className="mt-4 text-muted-ink">
            Requests, proposals, service listings and expert applications are each decided by a trained member of staff, who records a reason. Software helps them spot things; it does not decide. If a decision
            goes against you, you are told why and how to appeal.
          </p>
          <p className="mt-4">
            <Link href="/academic-integrity" className="link">
              Read the Academic Integrity Policy
            </Link>
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-xl border-[1.5px] border-ink bg-lime-soft p-6">
            <h3 className="font-display text-lg font-bold">Approved</h3>
            <div className="mt-4">
              <TickList items={PERMITTED_SUPPORT} />
            </div>
          </div>
          <div className="rounded-xl border-[1.5px] border-ink bg-peach-soft p-6">
            <h3 className="font-display text-lg font-bold">Declined, for everyone</h3>
            <div className="mt-4">
              <TickList items={PROHIBITED_SUPPORT} mark="✕" tone="bg-peach" />
            </div>
          </div>
        </div>
      </Wrap>

      {/* Money */}
      <section aria-labelledby="money" className="border-y border-line bg-white">
        <Wrap className="py-14 sm:py-16">
          <SectionTitle id="money" eyebrow="Payment, completion and disputes" title="Where the money is at each moment" />
          <div className="mt-8 grid gap-6 md:grid-cols-3">
            {[
              {
                title: "When you pay",
                body: "Payment goes through a payment provider's checkout. AfterClass has no wallet, no stored balance and never sees card details. Until launch, a clearly labelled simulated provider stands in and no money moves.",
              },
              {
                title: "While the session is pending",
                body: "The expert has not been paid. Either of you can cancel: before payment the booking simply closes; after payment a refund case opens and a person on our finance team decides it under the published policy.",
              },
              {
                title: "After you confirm",
                body: "The expert's share becomes payable. If you raise a problem instead, the payout is paused and stays paused until the case is decided. A payout can never be released on a contested booking.",
              },
            ].map((item, index) => (
              <div key={item.title} className={`rounded-xl border-[1.5px] border-ink p-6 ${["bg-lime-soft", "bg-blue-soft", "bg-grape-wash"][index]}`}>
                <h3 className="font-display text-xl font-bold">{item.title}</h3>
                <p className="mt-2">{item.body}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-muted-ink">
            Full detail on fees and refunds is on the{" "}
            <Link href="/pricing" className="link">
              pricing page
            </Link>
            .
          </p>
        </Wrap>
      </section>

      <Wrap as="section" className="pt-14">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border-[1.5px] border-ink bg-lime p-6 sm:p-10">
          <div className="max-w-xl">
            <h2 className="text-[1.75rem] font-bold sm:text-[2.25rem]">Ready when you are</h2>
            <p className="mt-2 text-lg">Joining is free and so is posting a request.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register">Create a free account</ButtonLink>
            <ButtonLink href="/faq" variant="secondary">
              Read the FAQ
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}
