import type { Metadata } from "next";
import Link from "next/link";
import { DEFAULT_BUYER_FEE_BPS, DEFAULT_SETTINGS, DEFAULT_TALENT_FEE_BPS, formatBps } from "@afterclass/core";
import { Sticker } from "@/components/brand/brand";
import { FeeExample, PageIntro, SectionTitle, TickList, Wrap } from "@/components/marketing/parts";
import { ButtonLink, Notice } from "@/components/ui/primitives";

export const metadata: Metadata = {
  title: "Pricing and fees",
  description:
    "Joining and the community are free. Experts set their own prices; AfterClass adds a 5% buyer service fee and takes 20% commission from the expert. Worked examples, what is excluded, and how refunds are decided.",
  alternates: { canonical: "/pricing" },
};

const RATES = { talentFeeBps: DEFAULT_TALENT_FEE_BPS, buyerFeeBps: DEFAULT_BUYER_FEE_BPS };

export default function PricingPage() {
  const noticeHours = DEFAULT_SETTINGS["booking.full_refund_notice_hours"];
  const lateShare = formatBps(DEFAULT_SETTINGS["booking.late_cancel_refund_bps"]);
  const disputeDays = DEFAULT_SETTINGS["booking.dispute_window_days"];
  const completionDays = DEFAULT_SETTINGS["booking.completion_window_days"];
  return (
    <>
      <PageIntro
        eyebrow="Pricing and fees"
        title={
          <>
            Every fee, <span className="squiggle">before</span> you pay it
          </>
        }
        lede="There are two fees on AfterClass and no others. Both are percentages of the session price an expert sets, and both are shown before anyone commits."
        art={
          <div className="flex flex-col items-start gap-4">
            <Sticker color="lime" tilt={-5} className="!text-lg">
              {formatBps(RATES.buyerFeeBps)} buyer service fee
            </Sticker>
            <Sticker color="lavender" tilt={4} className="!text-lg">
              {formatBps(RATES.talentFeeBps)} expert commission
            </Sticker>
            <Sticker color="peach" tilt={-2} className="!text-lg">
              £0 to join
            </Sticker>
          </div>
        }
      />

      <Wrap as="section">
        <Notice tone="warning" title="Proposed launch fees, test-mode payments">
          These fees are proposals that still need final approval and may change before launch. Payments currently run through a clearly labelled simulated provider: no card details are requested
          and no money moves.
        </Notice>
      </Wrap>

      <Wrap as="section" className="grid gap-4 py-12 lg:grid-cols-3">
        {[
          {
            tone: "bg-peach",
            title: "Free",
            items: ["Creating an account", "The community, study groups and office hours", "Posting a learning request", "Sending a proposal as an expert", "Applying as an expert or an organisation"],
          },
          {
            tone: "bg-lime",
            title: `Buyers: ${formatBps(RATES.buyerFeeBps)} service fee`,
            items: ["Added to the expert's session price", "Shown on every proposal and again at checkout", "The same for students and partner organisations", "Charged only when you accept a proposal and pay"],
          },
          {
            tone: "bg-lavender",
            title: `Experts: ${formatBps(RATES.talentFeeBps)} commission`,
            items: ["Deducted from your session price", "Only on sessions that are completed", "Shown per booking in your earnings", "No listing, bidding or subscription charges"],
          },
        ].map((column) => (
          <div key={column.title} className={`rounded-xl border-[1.5px] border-ink p-6 sm:p-7 ${column.tone}`}>
            <h2 className="text-2xl font-bold">{column.title}</h2>
            <ul className="mt-4 space-y-2.5">
              {column.items.map((item) => (
                <li key={item} className="flex gap-2.5">
                  <span aria-hidden className="font-bold">
                    —
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Wrap>

      <section aria-labelledby="examples" className="border-y border-line bg-white">
        <Wrap className="py-14 sm:py-16">
          <SectionTitle id="examples" eyebrow="Worked examples" title="The arithmetic, in the open" lede="These figures are produced by the same calculation the checkout uses. Amounts are held in pence and rounded to the nearest penny." />
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <FeeExample baseMinor={5000} rates={RATES} />
            <FeeExample baseMinor={10_000} rates={RATES} />
          </div>
          <p className="mt-6 max-w-3xl text-muted-ink">
            In each case AfterClass&rsquo;s gross fee is the service fee plus the commission. That is before payment processing costs, tax, refunds and the cost of running the service, so it is not
            profit.
          </p>
        </Wrap>
      </section>

      <Wrap as="section" className="grid gap-10 py-14 sm:py-16 lg:grid-cols-2">
        <div>
          <SectionTitle eyebrow="Not included" title="What these figures leave out" />
          <div className="mt-6">
            <TickList
              mark="i"
              tone="bg-blue"
              items={[
                <>
                  <strong>Taxes.</strong> Whether VAT or another tax applies, and to which part, has not been decided. Checkout would show any tax as its own line.
                </>,
                <>
                  <strong>Payment processing costs.</strong> These are paid by AfterClass out of its fees, not added to your price.
                </>,
                <>
                  <strong>Your own costs.</strong> Experts are responsible for their own tax affairs. Partners set and collect their own retail prices outside AfterClass.
                </>,
                <>
                  <strong>Currency conversion.</strong> Everything is in pounds sterling. Other currencies are not supported yet.
                </>,
              ]}
            />
          </div>
        </div>
        <div className="rounded-xl border-[1.5px] border-ink bg-band p-6 text-white sm:p-8">
          <h2 className="text-2xl font-bold">How your money is handled</h2>
          <ul className="mt-5 space-y-4 text-white/90">
            <li>
              <strong className="text-lime">No wallet, no stored balance.</strong> AfterClass does not hold funds for you or run an informal escrow. Money moves only through the payment provider.
            </li>
            <li>
              <strong className="text-lime">A booking is confirmed by the provider, not the browser.</strong> We wait for a signed confirmation before anything is marked as paid.
            </li>
            <li>
              <strong className="text-lime">Experts are paid after completion.</strong> Earnings become payable when the buyer confirms the session, and never while a problem is open.
            </li>
            <li>
              <strong className="text-lime">Everything leaves a record.</strong> Receipts, organisation invoices, expert statements and credit notes, backed by a ledger that cannot be edited.
            </li>
          </ul>
        </div>
      </Wrap>

      <section aria-labelledby="refunds" id="refunds" className="scroll-mt-24 border-y border-line bg-white">
        <Wrap className="py-14 sm:py-16">
          <SectionTitle eyebrow="Cancellations and refunds" title="Decided by a person, under a published policy" lede="The rules below are the current proposal and are subject to change after legal review. A refund is never automatic: a member of our finance team approves each one and records the reason." />
          <div className="mt-8 grid gap-x-10 gap-y-8 md:grid-cols-2">
            {[
              ["Before you pay", "Either side can cancel. Nothing is charged, and the request reopens so you can choose another proposal."],
              [
                `Cancelling with at least ${noticeHours} hours' notice`,
                "After payment, cancelling opens a refund case. With this much notice before the scheduled session, or before any session is scheduled, the recommendation is a full refund.",
              ],
              [`Cancelling with less than ${noticeHours} hours' notice`, `The recommendation is a ${lateShare} refund, reflecting the time the expert had set aside. The finance team can depart from it where the circumstances justify it.`],
              ["If the expert cancels", "The recommendation is a full refund."],
              [
                "If something went wrong with the session",
                `Raise a problem from the booking page, at any point up to ${disputeDays} days after completion. The expert's payout is paused while it is reviewed. Outcomes are: no refund, a part refund or a full refund.`,
              ],
              [
                "If you do not respond after a session",
                `Nothing happens automatically. After ${completionDays} days a member of staff reviews the session record and may confirm completion, and you are told.`,
              ],
            ].map(([title, detail]) => (
              <div key={title} className="border-t-[1.5px] border-ink pt-4">
                <h3 className="text-lg font-bold">{title}</h3>
                <p className="mt-1.5 text-muted-ink">{detail}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 max-w-3xl text-muted-ink">
            Refunds go back to the original payment method through the payment provider, and you receive a credit note. A part refund is shared between the expert&rsquo;s earnings and AfterClass&rsquo;s
            fees in proportion. See the{" "}
            <Link href="/terms" className="link">
              draft Terms of Service
            </Link>{" "}
            for the full wording.
          </p>
        </Wrap>
      </section>

      <Wrap as="section" className="pt-14">
        <div className="grid gap-6 rounded-xl border border-dashed border-line-strong p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div>
            <h2 className="text-xl font-bold">Not offered at launch</h2>
            <p className="mt-2 max-w-2xl text-muted-ink">
              Memberships, subscriptions, volume discounts, paid profile placement and referral credits. If any of them are introduced later, they will be announced here first and will never change a
              price you have already agreed.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/register">Join free</ButtonLink>
            <ButtonLink href="/faq#payments" variant="secondary">
              Payment FAQ
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}
