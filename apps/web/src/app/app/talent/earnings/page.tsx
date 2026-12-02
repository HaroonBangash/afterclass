import type { Metadata } from "next";
import Link from "next/link";
import { payments } from "@afterclass/server";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { Card, DataTable, EmptyState, Notice, PageHeader, SectionHeading, Stat } from "@/components/ui/primitives";
import { InvoiceTable } from "@/features/billing-views";
import { PayoutStatus } from "@/features/status";
import { completePayoutOnboardingAction } from "@/features/talent/actions";
import { TalentStatusBanner, ensureTalentProfile } from "@/features/talent/gate";
import { date, money } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Earnings" };

export default async function TalentEarningsPage() {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const [earnings, documents] = await Promise.all([payments.listEarnings(actor, { limit: 100 }), payments.listInvoices(actor, {}, { limit: 100 })]);
  const statements = documents.filter((document) => document.kind === "talent_statement");
  const { summary, items } = earnings;

  return (
    <>
      <PageHeader title="Earnings" lede="What each booking earns you, what has been paid and what is still on its way." />
      <TalentStatusBanner status={status} className="mb-6" />

      <Notice tone="warning" title="Payments are in test mode" className="mb-6">
        AfterClass is not moving real money yet. Payouts below go through a <strong>simulated</strong> provider, so these are records of test transactions only.
      </Notice>

      <section aria-label="Earnings summary" className="grid gap-3 sm:grid-cols-3">
        <Stat label="Paid out" value={money(summary.paidMinor)} tone="lime" />
        <Stat label="Upcoming" value={money(summary.upcomingMinor)} hint="Booked or awaiting release by our finance team" tone="blue" />
        <Stat label="On hold" value={money(summary.heldMinor)} hint={summary.heldMinor > 0 ? "See the reason on each row below" : "Nothing is held"} tone="peach" />
      </section>

      {/* ── Payout set-up ────────────────────────────────────────────── */}
      <section aria-labelledby="payout-setup" className="mt-8">
        <SectionHeading id="payout-setup">Payout details</SectionHeading>
        {summary.payoutReady ? (
          <Notice tone="positive" title="Payouts are set up">
            Your payout account is in place with the simulated provider. Earnings are paid after the buyer confirms a session and our finance team releases the payout.
          </Notice>
        ) : status === "approved" ? (
          <Card className="space-y-3">
            <h3 className="text-lg font-bold">Set up payouts</h3>
            <p className="text-muted-ink">
              With a real payment provider this is where you would confirm your identity and bank details on the provider&rsquo;s own secure pages. Until one is approved, this
              step uses a <strong className="text-ink">simulated provider</strong>: it asks for no documents or bank details, and no money will move.
            </p>
            <ActionForm action={completePayoutOnboardingAction}>
              <SubmitButton pendingLabel="Setting up…">Set up payouts (simulated)</SubmitButton>
            </ActionForm>
            <p className="text-sm text-muted-ink">Until payouts are set up, earnings from completed bookings are held safely, not lost.</p>
          </Card>
        ) : (
          <Notice tone="info">You can set up payouts once your profile has been verified.</Notice>
        )}
      </section>

      {/* ── Per booking ──────────────────────────────────────────────── */}
      <section aria-labelledby="by-booking" className="mt-10">
        <SectionHeading id="by-booking">By booking</SectionHeading>
        {items.length === 0 ? (
          <EmptyState title="No earnings yet" mark="£">
            Each paid booking appears here with its price, our commission, what you receive and its payout status.
          </EmptyState>
        ) : (
          <DataTable
            caption="Earnings by booking"
            columns={[{ label: "Booking" }, { label: "Price", align: "right" }, { label: "Commission", align: "right" }, { label: "Net", align: "right" }, { label: "Payable", align: "right" }, { label: "Payout" }, { label: "Paid" }]}
          >
            {items.map((item) => (
              <tr key={item.transfer_id}>
                <td>
                  <Link href={`/app/talent/bookings/${item.booking_id}`} className="link">
                    {item.booking_title}
                  </Link>
                </td>
                <td className="whitespace-nowrap text-right">{money(item.gross_minor, item.currency)}</td>
                <td className="whitespace-nowrap text-right">−{money(item.commission_minor, item.currency)}</td>
                <td className="whitespace-nowrap text-right">{money(item.net_minor, item.currency)}</td>
                <td className="whitespace-nowrap text-right font-semibold">
                  {money(item.payable_minor, item.currency)}
                  {item.payable_minor !== item.net_minor ? <span className="block text-xs font-normal text-muted-ink">after refund</span> : null}
                </td>
                <td>
                  <PayoutStatus state={item.state} />
                  {item.hold_reason ? <p className="mt-1 max-w-[16rem] text-sm text-warning-ink">{item.hold_reason}</p> : null}
                  {item.failure_reason ? <p className="mt-1 max-w-[16rem] text-sm text-danger-ink">{item.failure_reason} Our finance team has been alerted.</p> : null}
                  {item.state === "not_eligible" ? <p className="mt-1 max-w-[16rem] text-sm text-muted-ink">Payable once the buyer confirms the session.</p> : null}
                  {item.state === "eligible" ? <p className="mt-1 max-w-[16rem] text-sm text-muted-ink">Waiting for our finance team to release it.</p> : null}
                </td>
                <td className="whitespace-nowrap">
                  {item.paid_at ? date(item.paid_at) : "—"}
                  {item.provider_ref ? <span className="block max-w-[10rem] truncate font-mono text-xs text-muted-ink" title={item.provider_ref}>{item.provider_ref}</span> : null}
                </td>
              </tr>
            ))}
          </DataTable>
        )}
      </section>

      <section aria-labelledby="statements" className="mt-10">
        <SectionHeading id="statements">Earnings statements</SectionHeading>
        <p className="-mt-2 mb-3 text-sm text-muted-ink">One statement is issued for each payout, showing the price, commission and any refund adjustment.</p>
        <InvoiceTable items={statements} basePath="/app/talent/earnings" />
      </section>
    </>
  );
}
