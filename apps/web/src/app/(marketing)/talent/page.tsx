import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_BUYER_FEE_BPS, DEFAULT_TALENT_FEE_BPS, calculateFees, formatBps, formatMoney } from "@afterclass/core";
import { Rosette, Spark, Sticker } from "@/components/brand/brand";
import { SectionTitle, Step, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "For talent — teach what you know",
  description:
    "Apply to become a verified AfterClass expert. Free to join, no bidding fees, 20% commission on completed sessions, and requests that have already been checked for academic integrity.",
  alternates: { canonical: "/talent" },
};

const RATES = { talentFeeBps: DEFAULT_TALENT_FEE_BPS, buyerFeeBps: DEFAULT_BUYER_FEE_BPS };

export default function TalentPage() {
  const examples = [4000, 5000, 7500].map((base) => calculateFees(base, RATES));
  const keepPercent = formatBps(10_000 - RATES.talentFeeBps);
  return (
    <>
      <header className="border-b border-line bg-lavender">
        <div className="mx-auto grid max-w-content items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <div>
            <p className="eyebrow text-grape-deep">AfterClass Talent</p>
            <h1 className="mt-3 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.5rem]">Share what you know. Be paid fairly for teaching it.</h1>
            <p className="mt-5 max-w-xl text-lg sm:text-xl">
              For tutors, graduates, lecturers and practitioners. You set your price and keep {keepPercent} of it. We bring you learning requests that a person has already checked.
            </p>
            <div className="mt-7 flex flex-wrap gap-3.5">
              <ButtonLink href="/register?as=talent">Apply to teach</ButtonLink>
              <ButtonLink href="#verification" variant="secondary">
                How verification works
              </ButtonLink>
            </div>
          </div>
          <div aria-hidden className="relative mx-auto hidden h-56 w-64 lg:block">
            <Rosette className="absolute left-4 top-0 h-44 w-44 -rotate-6" fill="#FFFFFF" />
            <Sticker color="lime" tilt={7} className="absolute bottom-2 right-0">
              Keep {keepPercent}
            </Sticker>
            <Spark className="float-slow absolute right-2 top-2 h-11 w-11" fill="#FFE2CF" />
          </div>
        </div>
      </header>

      <Wrap as="section" className="py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <SectionTitle eyebrow="The deal" title="Straightforward, in both directions" />
            <p className="mt-4 text-muted-ink">What you can expect from us, and what we ask of you.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-xl border-[1.5px] border-ink bg-lime-soft p-6">
              <h3 className="font-display text-lg font-bold">From AfterClass</h3>
              <div className="mt-4">
                <TickList
                  items={[
                    "Free to apply and free to send proposals. No bidding fees, no paid placement.",
                    `${formatBps(RATES.talentFeeBps)} commission, taken only from sessions that are completed.`,
                    "Requests screened for academic integrity before you ever see them.",
                    "Clear earnings: gross, commission, net and payout status for every booking.",
                    "A fair start for new experts in how profiles are ordered.",
                  ]}
                />
              </div>
            </div>
            <div className="rounded-xl border-[1.5px] border-ink bg-white p-6">
              <h3 className="font-display text-lg font-bold">From you</h3>
              <div className="mt-4">
                <TickList
                  tone="bg-lavender"
                  items={[
                    "Evidence of who you are and what you are qualified to teach.",
                    "Teaching, coaching and permitted feedback only. Never completing a learner's assessed work.",
                    "No grade promises, in proposals, listings or messages.",
                    "Keep contact and payment on the platform.",
                    "Turn up, and record a short summary after each session.",
                  ]}
                />
              </div>
            </div>
          </div>
        </div>
      </Wrap>

      <section aria-labelledby="verification" className="scroll-mt-24 bg-band text-white" id="verification">
        <Wrap className="grid gap-10 py-14 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div>
            <p className="eyebrow text-lime">Verification</p>
            <h2 className="mt-3 text-[1.75rem] font-bold sm:text-[2.25rem]">Verified on evidence, not on sign-up</h2>
            <p className="mt-4 text-white/85">
              Creating an account does not make anyone an expert here. A member of our verification team reads each application and records a decision with a reason. That is what makes the badge worth
              something to learners, and to you.
            </p>
            <p className="mt-4 text-white/85">Your evidence is stored privately and seen only by verification staff. It is never shown to buyers.</p>
          </div>
          <ol className="space-y-6">
            {[
              ["Build your profile", "Headline, how you teach, qualifications, experience, languages, hourly rate, subjects and weekly availability."],
              ["Add evidence we can check", "A certificate, a professional register entry, a staff page — a document or a link. At least one item is required."],
              ["A verifier decides", "Approved, a request for more information, or declined with the reason. You can re-apply or appeal."],
              ["Only supported skills are shown", "If your evidence covers accounting but not Excel, accounting is listed. Add a skill later and it stays hidden until it is confirmed."],
              ["Set up payouts", "Payout onboarding is handled by the payment provider. Until that is done, earnings are held for you rather than lost."],
            ].map(([title, detail], index) => (
              <li key={title} className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-4">
                <span aria-hidden className="font-display text-3xl font-bold text-lime">
                  {index + 1}
                </span>
                <div>
                  <h3 className="text-lg font-bold">{title}</h3>
                  <p className="mt-1 text-white/85">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </Wrap>
      </section>

      <Wrap as="section" className="py-14 sm:py-16">
        <SectionTitle eyebrow="Earnings" title={`You set the price. You keep ${keepPercent}.`} lede="Commission is the only charge, and it applies only when a session is completed. The buyer's service fee is added on their side and does not come out of your price." />
        <div className="mt-8 overflow-x-auto rounded-xl border-[1.5px] border-ink bg-white" role="region" aria-label="Earnings examples" tabIndex={0}>
          <table className="w-full min-w-[34rem] border-collapse text-left">
            <caption className="sr-only">Worked earnings examples at the proposed launch commission</caption>
            <thead>
              <tr className="border-b-[1.5px] border-ink bg-grape-wash">
                <th scope="col" className="px-5 py-3.5 font-display">
                  Your session price
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-display">
                  Commission ({formatBps(RATES.talentFeeBps)})
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-display">
                  You receive
                </th>
                <th scope="col" className="px-5 py-3.5 text-right font-display">
                  The buyer pays
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {examples.map((fees) => (
                <tr key={fees.baseMinor}>
                  <th scope="row" className="px-5 py-3.5 font-bold">
                    {formatMoney(fees.baseMinor)}
                  </th>
                  <td className="px-5 py-3.5 text-right">−{formatMoney(fees.talentFeeMinor)}</td>
                  <td className="px-5 py-3.5 text-right font-display text-lg font-bold">{formatMoney(fees.talentNetMinor)}</td>
                  <td className="px-5 py-3.5 text-right text-muted-ink">{formatMoney(fees.totalMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-3xl text-sm text-muted-ink">
          Proposed launch fees, before any tax you are responsible for. AfterClass does not promise work, a number of bookings or a level of earnings: how much you teach depends on demand in your
          subjects and on the proposals you send. Payments run in a test mode until launch.
        </p>
      </Wrap>

      <section className="border-y border-line bg-white">
        <Wrap className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
          <div>
            <SectionTitle eyebrow="Your workspace" title="From opportunity to payout" />
            <ol className="mt-7 space-y-6">
              <Step number={1} title="Opportunities" tone="bg-lime">
                Approved requests in your verified subjects, with the learning goal, level, budget and timing. The learner&rsquo;s identity is not shown.
              </Step>
              <Step number={2} title="Proposals" tone="bg-peach">
                One per request: your teaching plan, scope, session length, availability, price and an expiry date. You can withdraw an open proposal.
              </Step>
              <Step number={3} title="Bookings and sessions" tone="bg-blue">
                Agree a time by mutual consent, add a meeting link, and record delivery with a short summary afterwards.
              </Step>
              <Step number={4} title="Earnings" tone="bg-lavender">
                Every booking shows gross, commission and net, and whether the payout is pending, on hold, paid or failed — with the reason.
              </Step>
            </ol>
          </div>
          <div className="space-y-5">
            <div className="rounded-xl border-[1.5px] border-ink bg-canvas p-6">
              <h3 className="font-display text-lg font-bold">How new experts are treated</h3>
              <p className="mt-2 text-muted-ink">
                Profiles are ordered by verified skill, reviews, reliability, availability and conduct. Until you have three completed sessions you get a modest boost, and your profile is labelled
                &ldquo;New on AfterClass&rdquo; rather than shown with an empty rating. Nobody can pay to rank higher.
              </p>
            </div>
            <div className="rounded-xl border-[1.5px] border-ink bg-canvas p-6">
              <h3 className="font-display text-lg font-bold">Beyond one-to-one</h3>
              <p className="mt-2 text-muted-ink">
                Publish ready-made sessions in the{" "}
                <Link href="/services" className="link">
                  service catalogue
                </Link>
                , host free office hours in a subject community, and take requests from partner organisations through the same marketplace.
              </p>
            </div>
            <div className="rounded-xl border-[1.5px] border-ink bg-canvas p-6">
              <h3 className="font-display text-lg font-bold">If something goes wrong</h3>
              <p className="mt-2 text-muted-ink">
                A buyer can raise a problem on a booking. The payout is paused, both sides are heard by the same team, and a person on our finance team decides. Decisions come with reasons.
              </p>
            </div>
          </div>
        </Wrap>
      </section>

      <Wrap as="section" className="pt-14">
        <div className="flex flex-wrap items-center justify-between gap-6 rounded-xl border-[1.5px] border-ink bg-grape p-6 text-white sm:p-10">
          <div className="max-w-xl">
            <h2 className="text-[1.75rem] font-bold sm:text-[2.25rem]">Already a student here?</h2>
            <p className="mt-2 text-lg text-white/90">You do not need a second account. Start a talent application from your workspace and keep learning with the same login.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register?as=talent" variant="lime">
              Apply to teach
            </ButtonLink>
            <Link href="/faq#talent" className="btn border-white bg-transparent text-white hover:bg-white/10">
              Talent FAQ
            </Link>
          </div>
        </div>
      </Wrap>
    </>
  );
}
