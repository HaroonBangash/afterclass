import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRANSFER_STATE_LABEL, formatBps, staffCan, type TransferState } from "@afterclass/core";
import { bookings } from "@afterclass/server";
import { Panel, StatePill, bookingLabel, humanise, load } from "@/components/ops/ui";
import { DefinitionList, PageHeader } from "@/components/ui/primitives";
import { dateTime, isUuid, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Booking" };

const scopeText = (scope: Record<string, unknown>, key: string): string => (typeof scope[key] === "string" || typeof scope[key] === "number" ? String(scope[key]) : "—");

export default async function OpsBookingPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("bookings.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const booking = await load(bookings.getBooking(actor, id));
  const seesMoney = staffCan(actor.staffRoles, "finance.view") || staffCan(actor.staffRoles, "disputes.view");

  return (
    <>
      <PageHeader
        back={{ href: "/ops/bookings", label: "Bookings" }}
        eyebrow={`${booking.subject} · ${booking.buyer_type === "partner" ? "Partner booking" : "Student booking"}`}
        title={booking.title}
        actions={<StatePill state={booking.state} label={bookingLabel(booking.state)} />}
        lede={`Created ${dateTime(booking.created_at)}`}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="Agreed scope (frozen at selection)">
            <DefinitionList
              items={[
                { term: "Specialist", value: booking.talent_name },
                { term: "Buyer", value: booking.learner_pseudonym ? `${booking.buyer_label} · learner ${booking.learner_pseudonym}` : booking.buyer_label },
                { term: "Learning goal", value: scopeText(booking.scope, "learning_goal") },
                { term: "Learning plan", value: scopeText(booking.scope, "learning_plan") },
                { term: "Scope", value: scopeText(booking.scope, "scope") },
                { term: "Sessions", value: `${scopeText(booking.scope, "session_count")} × ${scopeText(booking.scope, "session_minutes")} minutes` },
                { term: "Institutional rules", value: scopeText(booking.scope, "institutional_rules") },
                { term: "Policy version", value: booking.policy_version },
              ]}
            />
          </Panel>

          <Panel title="Sessions">
            {booking.sessions.length === 0 ? (
              <p className="text-muted-ink">No session has been proposed yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {booking.sessions.map((session) => (
                  <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                    <span>
                      {dateTime(session.starts_at, session.timezone)}
                      {session.note ? <span className="block text-sm text-muted-ink">{session.note}</span> : null}
                    </span>
                    <StatePill state={session.status} />
                  </li>
                ))}
              </ul>
            )}
            {booking.delivery_summary ? (
              <>
                <h3 className="mt-4 font-display font-bold">Delivery summary from the specialist</h3>
                <p className="mt-1 whitespace-pre-line break-words rounded-md bg-grape-wash px-4 py-3 text-[0.9375rem]">{booking.delivery_summary}</p>
                <p className="mt-1 text-sm text-muted-ink">Recorded {dateTime(booking.delivered_at)}</p>
              </>
            ) : null}
          </Panel>

          <Panel title="History">
            <ol className="space-y-2 text-[0.9375rem]">
              {booking.history.map((step, index) => (
                <li key={index} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">
                    {step.from_state ? `${humanise(step.from_state)} → ` : ""}
                    {humanise(step.to_state)}
                  </span>
                  <span className="text-muted-ink">
                    {step.actor_name ?? humanise(step.actor_kind)} · {dateTime(step.created_at)}
                  </span>
                  {step.reason ? <span className="w-full text-muted-ink">“{step.reason}”</span> : null}
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <div className="space-y-5">
          {seesMoney ? (
            <Panel title="Money">
              <DefinitionList
                items={[
                  { term: "Session value", value: money(booking.base_minor, booking.currency) },
                  { term: `Buyer fee (${formatBps(booking.fee_rates.buyerFeeBps)})`, value: money(booking.buyer_fee_minor, booking.currency) },
                  { term: "Buyer total", value: money(booking.total_minor, booking.currency) },
                  { term: `Commission (${formatBps(booking.fee_rates.talentFeeBps)})`, value: money(booking.talent_fee_minor, booking.currency) },
                  { term: "Specialist net", value: money(booking.talent_net_minor, booking.currency) },
                  {
                    term: "Payment",
                    value: booking.payment ? (
                      <>
                        <StatePill state={booking.payment.state} /> {booking.payment.refunded_minor > 0 ? `· ${money(booking.payment.refunded_minor, booking.currency)} refunded` : ""}
                      </>
                    ) : (
                      "No payment yet"
                    ),
                  },
                  {
                    term: "Payout",
                    value: booking.payout ? (
                      <>
                        <StatePill state={booking.payout.state} label={TRANSFER_STATE_LABEL[booking.payout.state as TransferState]} /> · {money(booking.payout.amount_minor, booking.currency)}
                        {booking.payout.hold_reason ? <span className="block text-sm text-muted-ink">{booking.payout.hold_reason}</span> : null}
                        {booking.payout.failure_reason ? <span className="block text-sm text-danger-ink">{booking.payout.failure_reason}</span> : null}
                      </>
                    ) : (
                      "Not created yet"
                    ),
                  },
                ]}
              />
            </Panel>
          ) : null}

          <Panel title="Cases">
            {booking.open_case ? (
              <p>
                <StatePill work state={booking.open_case.state} label={`${humanise(booking.open_case.kind)} ${booking.open_case.state}`} />{" "}
                {staffCan(actor.staffRoles, "disputes.view") ? (
                  <Link href={`/ops/cases/${booking.open_case.id}`} className="link">
                    Open the case
                  </Link>
                ) : null}
                <span className="mt-2 block whitespace-pre-line break-words text-[0.9375rem]">{booking.open_case.detail}</span>
              </p>
            ) : booking.last_case ? (
              <DefinitionList
                items={[
                  { term: "Last case", value: humanise(booking.last_case.kind) },
                  { term: "Outcome", value: booking.last_case.outcome ? humanise(booking.last_case.outcome) : "—" },
                  { term: "Reason", value: booking.last_case.decision_reason ?? "—" },
                  { term: "Decided", value: dateTime(booking.last_case.decided_at) },
                ]}
              />
            ) : (
              <p className="text-muted-ink">No dispute or refund case has been raised on this booking.</p>
            )}
          </Panel>

          {booking.cancel_reason ? (
            <Panel title="Cancellation">
              <p className="whitespace-pre-line break-words">{booking.cancel_reason}</p>
              <p className="mt-1 text-sm text-muted-ink">{dateTime(booking.cancelled_at)}</p>
            </Panel>
          ) : null}
        </div>
      </div>
    </>
  );
}
