import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRANSFER_STATE_LABEL, staffCan, type TransferState } from "@afterclass/core";
import { payments } from "@afterclass/server";
import { NotesPanel, Panel, SimulatedProviderNotice, StatePill, bookingLabel, humanise, load } from "@/components/ops/ui";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { DefinitionList, Notice, PageHeader } from "@/components/ui/primitives";
import { dateTime, isUuid, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addCaseNoteAction, assignCaseAction, resolveCaseAction } from "../../actions";

export const metadata: Metadata = { title: "Case" };

export default async function CasePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("disputes.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const record = await load(payments.getCase(actor, id));
  const open = record.state === "open" || record.state === "investigating";
  const canDecide = staffCan(actor.staffRoles, "finance.refund");
  const canTriage = staffCan(actor.staffRoles, "disputes.triage");
  const refundable = record.money.paid_minor - record.money.refunded_minor;
  const paidOut = record.money.transfer_state === "paid" || record.money.transfer_state === "pending";

  return (
    <>
      <PageHeader
        back={{ href: "/ops/cases", label: "Disputes and refunds" }}
        eyebrow={`${humanise(record.kind)}${record.category ? ` · ${humanise(record.category)}` : ""}`}
        title={record.booking_title}
        actions={<StatePill work state={record.state} label={record.outcome ? `${humanise(record.state)} · ${humanise(record.outcome)}` : undefined} />}
        lede={`Opened ${dateTime(record.created_at)}${record.opened_by_name ? ` by ${record.opened_by_name}` : " automatically"}`}
      />
      <SimulatedProviderNotice />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="What was raised">
            <p className="whitespace-pre-line break-words">{record.detail}</p>
            {staffCan(actor.staffRoles, "bookings.view") ? (
              <p className="mt-3">
                <Link href={`/ops/bookings/${record.booking_id}`} className="link">
                  Open the booking, its sessions and history
                </Link>
              </p>
            ) : null}
          </Panel>

          <Panel title="Money on this booking">
            <DefinitionList
              items={[
                { term: "Booking state", value: <StatePill state={record.booking_state} label={bookingLabel(record.booking_state)} /> },
                { term: "Session value", value: money(record.money.base_minor, record.currency) },
                { term: "Buyer fee", value: money(record.money.buyer_fee_minor, record.currency) },
                { term: "Buyer paid", value: money(record.money.paid_minor, record.currency) },
                { term: "Already refunded", value: money(record.money.refunded_minor, record.currency) },
                { term: "Still refundable", value: <strong>{money(refundable, record.currency)}</strong> },
                { term: "Commission", value: money(record.money.talent_fee_minor, record.currency) },
                { term: "Specialist net (as agreed)", value: money(record.money.talent_net_minor, record.currency) },
                {
                  term: "Payout",
                  value: record.money.transfer_state ? (
                    <>
                      <StatePill state={record.money.transfer_state} label={TRANSFER_STATE_LABEL[record.money.transfer_state as TransferState]} /> · {money(record.money.transfer_minor, record.currency)}
                    </>
                  ) : (
                    "Not created"
                  ),
                },
                ...(record.requested_minor ? [{ term: "Refund suggested by policy", value: money(record.requested_minor, record.currency) }] : []),
              ]}
            />
            {paidOut ? (
              <Notice tone="warning" className="mt-4" title="The specialist has already been paid">
                A refund now is recorded against a recovery receivable and raises a finance exception: the provider does not claw the payout back automatically.
              </Notice>
            ) : null}
          </Panel>

          {record.refunds.length > 0 ? (
            <Panel title="Refunds on this case">
              <ul className="divide-y divide-line">
                {record.refunds.map((refund) => (
                  <li key={refund.id} className="flex items-center justify-between gap-3 py-2.5">
                    <span>
                      {money(refund.amount_minor, record.currency)} <span className="text-sm text-muted-ink">· {dateTime(refund.created_at)}</span>
                    </span>
                    <StatePill state={refund.state === "succeeded" ? "completed" : refund.state} label={humanise(refund.state)} />
                  </li>
                ))}
              </ul>
            </Panel>
          ) : null}
        </div>

        <div className="space-y-5">
          {open ? (
            <>
              <Panel title="Ownership">
                <p className="text-[0.9375rem]">{record.assigned_to_name ? `Assigned to ${record.assigned_to_name}.` : "Nobody has picked this up yet."}</p>
                {canTriage ? (
                  <ActionForm action={assignCaseAction} className="mt-3">
                    <input type="hidden" name="id" value={record.id} />
                    <SubmitButton variant="secondary" size="sm" pendingLabel="Assigning…">
                      Assign to me
                    </SubmitButton>
                  </ActionForm>
                ) : null}
              </Panel>

              {record.kind === "chargeback" ? (
                <Notice tone="info" title="Chargebacks are resolved with the payment provider">
                  The outcome is recorded as ledger adjustments by finance. There is no decision to make on this page.
                </Notice>
              ) : canDecide ? (
                <Panel title="Finance decision">
                  <ActionForm action={resolveCaseAction} className="space-y-4">
                    <input type="hidden" name="id" value={record.id} />
                    <Select
                      name="outcome"
                      label="Outcome"
                      required
                      placeholder="Choose an outcome"
                      options={[
                        { value: "release_to_talent", label: record.kind === "refund" ? "Decline the refund — booking continues" : "Release to the specialist — no refund" },
                        { value: "full_refund", label: `Full refund (${money(refundable, record.currency)})` },
                        { value: "partial_refund", label: "Partial refund" },
                      ]}
                    />
                    <Field
                      name="refund"
                      label="Partial refund amount"
                      prefix="£"
                      inputMode="decimal"
                      placeholder="0.00"
                      hint={`Only for a partial refund. Must be less than ${money(refundable, record.currency)}. It is split pro rata between the specialist's net and platform fees.`}
                    />
                    <TextArea name="reason" label="Reason" rows={4} required hint="Cite the policy and the evidence. Both parties are told a decision was made; this text is stored on the case." />
                    <SubmitButton pendingLabel="Recording…">Record decision</SubmitButton>
                  </ActionForm>
                </Panel>
              ) : (
                <Notice tone="info" title="A finance decision is needed">
                  Your role can view and triage this case. Refund and release decisions are made by staff with the finance role, and never by the person who raised the case.
                </Notice>
              )}
            </>
          ) : (
            <Panel title="Decision">
              <DefinitionList
                items={[
                  { term: "Outcome", value: record.outcome ? humanise(record.outcome) : "—" },
                  { term: "Decided by", value: record.decided_by_name ?? "—" },
                  { term: "Decided", value: dateTime(record.decided_at) },
                  { term: "Reason", value: record.decision_reason ?? "—" },
                  { term: "Policy version", value: record.policy_version },
                ]}
              />
            </Panel>
          )}
          <NotesPanel notes={record.notes} action={addCaseNoteAction} hiddenName="id" hiddenValue={record.id} />
        </div>
      </div>
    </>
  );
}
