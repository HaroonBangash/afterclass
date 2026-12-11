import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_BUYER_FEE_BPS, DEFAULT_TALENT_FEE_BPS, ORG_ROLES, ORG_ROLE_LABEL, ORG_TYPES, PROHIBITED_SUPPORT, calculateFees, formatMoney } from "@afterclass/core";
import { Building, Sticker } from "@/components/brand/brand";
import { FeeExample, SectionTitle, Step, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "AfterClass Partners — for educational businesses",
  description:
    "Verified tutoring agencies, language schools and training providers arrange specialist sessions for their own authorised learners, with a team workspace, organisation invoices and strict data separation.",
  alternates: { canonical: "/partners" },
};

const RATES = { talentFeeBps: DEFAULT_TALENT_FEE_BPS, buyerFeeBps: DEFAULT_BUYER_FEE_BPS };

const ROLE_DETAIL: Record<(typeof ORG_ROLES)[number], string> = {
  owner: "Everything: organisation settings, the team, billing details, learner references, requests, bookings and invoices.",
  coordinator: "Day-to-day procurement: learner references, requests, choosing proposals, paying, scheduling and messaging experts. No team or billing settings.",
  billing: "Invoices, payment history and paying for bookings. No learner references, requests or messages.",
  viewer: "Read-only view of requests and bookings for reporting. Cannot change anything, and does not see meeting links.",
};

export default function PartnersPage() {
  const example = calculateFees(7000, RATES);
  return (
    <>
      <header className="border-b-[1.5px] border-ink bg-blue">
        <div className="mx-auto grid max-w-content items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div>
            <p className="eyebrow">AfterClass Partners</p>
            <h1 className="mt-3 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.4rem]">Specialist teaching capacity, when your own team is full</h1>
            <p className="mt-5 max-w-xl text-lg sm:text-xl">
              A workspace for educational businesses to arrange verified specialists for their own learners. You keep your customer relationship and your pricing. We handle the marketplace, the
              specialist&rsquo;s pay and the paperwork.
            </p>
            <div className="mt-7 flex flex-wrap gap-3.5">
              <ButtonLink href="/register?as=partner">Apply as an organisation</ButtonLink>
              <ButtonLink href="/contact" variant="secondary">
                Talk to us first
              </ButtonLink>
            </div>
          </div>
          <div aria-hidden className="relative mx-auto hidden lg:block">
            <Building className="h-52 w-auto" />
            <Sticker color="lime" tilt={-7} className="absolute -left-10 top-4">
              One team, one invoice
            </Sticker>
          </div>
        </div>
      </header>

      <Wrap as="section" className="py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <SectionTitle eyebrow="Who it is for" title="Businesses that teach" />
            <p className="mt-4 text-muted-ink">We verify each organisation before it can post a request or pay. We look at who you are, what you actually offer and how your learners agree to outside tutors.</p>
            <ul className="mt-5 flex flex-wrap gap-2">
              {ORG_TYPES.filter((type) => type.value !== "other").map((type) => (
                <li key={type.value} className="rounded-md border border-ink bg-white px-3 py-1.5 text-sm font-bold">
                  {type.label}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border-[1.5px] border-ink bg-lime-soft p-6">
              <h3 className="font-display text-lg font-bold">What we check</h3>
              <div className="mt-4">
                <TickList
                  items={[
                    "Legal name, country and any registration number.",
                    "Your public service offering, usually your website.",
                    "That the person applying is authorised to act for the business.",
                    "How learners consent to specialists you arrange.",
                    "That you do not offer or procure completed assessed work.",
                  ]}
                />
              </div>
            </div>
            <div className="rounded-xl border-[1.5px] border-ink bg-peach-soft p-6">
              <h3 className="font-display text-lg font-bold">Not available through any partner</h3>
              <div className="mt-4">
                <TickList items={PROHIBITED_SUPPORT} mark="✕" tone="bg-peach" />
              </div>
              <p className="mt-4 text-sm">Every partner request passes the same human review as a student&rsquo;s. An intermediary does not change what is allowed.</p>
            </div>
          </div>
        </div>
      </Wrap>

      <section aria-labelledby="flow" className="border-y border-line bg-white">
        <Wrap className="grid gap-10 py-14 sm:py-16 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <div>
            <SectionTitle id="flow" eyebrow="How procurement works" title="From a learner's need to a paid invoice" />
            <ol className="mt-8 space-y-6">
              <Step number={1} title="Record a learner reference" tone="bg-blue">
                A pseudonym (for example AC-L001), the authority you hold, its limits, what may be shared and, if you wish, when it expires. No names, emails or documents: the learner does not need an
                AfterClass account.
              </Step>
              <Step number={2} title="Post a request for that learner" tone="bg-lime">
                Subject, learning goal, level, timing and budget. It is reviewed before any specialist sees it, and specialists never see your organisation&rsquo;s staff details or the reference&rsquo;s
                authority notes.
              </Step>
              <Step number={3} title="Compare and select" tone="bg-peach">
                Proposals arrive side by side with the full price. Selecting one freezes scope and price and creates a single booking.
              </Step>
              <Step number={4} title="The organisation pays" tone="bg-lavender">
                Through the payment provider&rsquo;s checkout. You receive an organisation invoice for the platform amount. What you charge your own customer is your business and is never recorded here.
              </Step>
              <Step number={5} title="Coordinate, confirm, repeat" tone="bg-blue">
                Agree session times, pass the meeting link to your learner, confirm delivery, and save specialists you want to work with again.
              </Step>
            </ol>
          </div>
          <div className="lg:pt-24">
            <FeeExample
              baseMinor={7000}
              rates={RATES}
              title={`Example: a ${formatMoney(example.baseMinor)} specialist session`}
              buyerLabel="Your organisation pays"
              sticker
              footnote={
                <>
                  If you sold that support to your customer for £100.00, you would keep {formatMoney(10_000 - example.totalMinor)} before your own costs and taxes. Your retail price is illustrative: it sits
                  outside AfterClass. Proposed launch fees, before applicable taxes.
                </>
              }
            />
          </div>
        </Wrap>
      </section>

      <Wrap as="section" className="py-14 sm:py-16">
        <SectionTitle eyebrow="Your team" title="Four roles, least privilege by default" lede="The owner invites people by email. Each invitation works once, only for the address it was sent to. Remove someone and their access ends on their next click." />
        <dl className="mt-8 divide-y divide-line border-y border-line">
          {ORG_ROLES.map((role) => (
            <div key={role} className="grid gap-1 py-5 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-6">
              <dt className="font-display text-lg font-bold">{ORG_ROLE_LABEL[role]}</dt>
              <dd className="text-muted-ink">{ROLE_DETAIL[role]}</dd>
            </div>
          ))}
        </dl>
      </Wrap>

      <section className="bg-band text-white">
        <Wrap className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-lime">Separation and privacy</p>
            <h2 className="mt-3 text-[1.75rem] font-bold sm:text-[2.25rem]">Your organisation&rsquo;s records are yours alone</h2>
            <p className="mt-4 text-white/85">
              Every request, booking, invoice, conversation and learner reference is scoped to your organisation on our servers. Another partner asking for one of your records gets the same answer as
              if it did not exist.
            </p>
          </div>
          <ul className="space-y-4">
            {[
              ["Minimal learner data", "A pseudonym and the authority you hold. Nothing that identifies the learner is required or wanted."],
              ["Learners are informed", "You confirm each learner knows an AfterClass specialist is involved and what is shared with them."],
              ["Authority can lapse or be withdrawn", "An expired or revoked reference blocks new requests and bookings for that learner."],
              ["Ongoing compliance", "Rejected requests, disputes and reports are visible to our team per organisation. Repeated problems lead to suspension and review."],
            ].map(([title, detail]) => (
              <li key={title} className="border-t border-white/20 pt-4">
                <h3 className="font-bold text-lime">{title}</h3>
                <p className="mt-1 text-white/85">{detail}</p>
              </li>
            ))}
          </ul>
        </Wrap>
      </section>

      <Wrap as="section" className="pt-14">
        <div className="grid items-center gap-6 rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-10 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="max-w-2xl">
            <h2 className="text-[1.75rem] font-bold sm:text-[2.25rem]">Start with an application</h2>
            <p className="mt-2 text-lg text-muted-ink">
              Create an account, choose &ldquo;I represent a business&rdquo; and tell us about your organisation. There is no fee to apply and no subscription. Volume pricing and memberships are not
              offered at launch.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register?as=partner">Apply as an organisation</ButtonLink>
            <Link href="/faq#partners" className="btn btn-quiet">
              Partner FAQ →
            </Link>
          </div>
        </div>
      </Wrap>
    </>
  );
}
