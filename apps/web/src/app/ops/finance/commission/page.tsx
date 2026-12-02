import type { Metadata } from "next";
import { calculateFees, formatBps, staffCan } from "@afterclass/core";
import { fees } from "@afterclass/server";
import { FinanceHeader } from "@/components/ops/finance";
import { Panel } from "@/components/ops/ui";
import { ActionForm, Field, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { DataTable, Notice, StatusPill } from "@/components/ui/primitives";
import { dateTime, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { createFeeScheduleAction } from "../../actions";

export const metadata: Metadata = { title: "Finance · Commission" };

const APPLIES: Record<string, string> = { all: "All buyers", student: "Students only", partner: "Partners only" };

export default async function CommissionPage() {
  const actor = await requireStaff("finance.view");
  const schedules = await fees.listFeeSchedules(actor);
  const canChange = staffCan(actor.staffRoles, "finance.commission");
  // The schedule in force for each buyer type is the newest one that applies to it.
  const inForce = (buyer: "student" | "partner") => schedules.find((s) => s.applies_to === buyer || s.applies_to === "all");
  const current = [
    { buyer: "Students", schedule: inForce("student") },
    { buyer: "Partners", schedule: inForce("partner") },
  ];

  return (
    <>
      <FinanceHeader current="commission" lede="Marketplace fees. A new schedule prices bookings created from then on; every existing booking keeps the rates it was agreed at." />

      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        {current.map(({ buyer, schedule }) => {
          if (!schedule) return null;
          const example = calculateFees(5000, { talentFeeBps: schedule.talent_fee_bps, buyerFeeBps: schedule.buyer_fee_bps, taxBps: schedule.tax_bps });
          return (
            <Panel key={buyer} title={`In force for ${buyer.toLowerCase()}`}>
              <p className="text-[0.9375rem]">
                Talent commission <strong>{formatBps(schedule.talent_fee_bps)}</strong> · buyer service fee <strong>{formatBps(schedule.buyer_fee_bps)}</strong>
              </p>
              <dl className="mt-3 space-y-1.5 rounded-md bg-grape-wash p-4 text-[0.9375rem]">
                <div className="flex justify-between gap-4">
                  <dt>Worked example: session price</dt>
                  <dd className="tabular-nums">{money(example.baseMinor)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Buyer pays</dt>
                  <dd className="font-bold tabular-nums">{money(example.totalMinor)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Specialist receives</dt>
                  <dd className="font-bold tabular-nums">{money(example.talentNetMinor)}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt>Gross platform fees</dt>
                  <dd className="font-bold tabular-nums">{money(example.platformFeeMinor)}</dd>
                </div>
              </dl>
              <p className="mt-2 text-sm text-muted-ink">Before processing costs, refunds and any applicable tax.</p>
            </Panel>
          );
        })}
      </div>

      {canChange ? (
        <Panel title="Set a new fee schedule" className="mb-6">
          <Notice tone="warning" className="mb-4" title="This changes what new buyers are charged">
            Fee levels are a founder and finance decision. Schedules are append-only: to undo a change, add another schedule.
          </Notice>
          <ActionForm action={createFeeScheduleAction} className="grid gap-4 sm:grid-cols-3">
            <Field name="talentPercent" label="Talent commission" type="number" step="0.01" min={0} max={50} required hint="Percent of the session price, 0–50." defaultValue={20} />
            <Field name="buyerPercent" label="Buyer service fee" type="number" step="0.01" min={0} max={20} required hint="Percent added at checkout, 0–20." defaultValue={5} />
            <Select
              name="appliesTo"
              label="Applies to"
              required
              defaultValue="all"
              options={[
                { value: "all", label: "All buyers" },
                { value: "student", label: "Students only" },
                { value: "partner", label: "Partners only" },
              ]}
            />
            <TextArea name="reason" label="Reason" rows={3} required className="sm:col-span-3" hint="Who approved the change and why. Recorded in the audit log." />
            <div className="sm:col-span-3">
              <SubmitButton pendingLabel="Saving…">Save new schedule</SubmitButton>
            </div>
          </ActionForm>
        </Panel>
      ) : null}

      <h2 className="mb-3.5 text-xl font-bold">Schedule history</h2>
      <DataTable caption="Fee schedules" columns={[{ label: "Active from" }, { label: "Applies to" }, { label: "Talent commission", align: "right" }, { label: "Buyer fee", align: "right" }, { label: "Reason" }, { label: "Set by" }]}>
        {schedules.map((schedule, index) => (
          <tr key={schedule.id}>
            <td className="whitespace-nowrap">
              {dateTime(schedule.active_from)}
              {index === 0 ? (
                <span className="ml-2">
                  <StatusPill tone="positive">Newest</StatusPill>
                </span>
              ) : null}
            </td>
            <td>{APPLIES[schedule.applies_to] ?? schedule.applies_to}</td>
            <td className="text-right tabular-nums">{formatBps(schedule.talent_fee_bps)}</td>
            <td className="text-right tabular-nums">{formatBps(schedule.buyer_fee_bps)}</td>
            <td className="max-w-sm break-words">{schedule.reason}</td>
            <td>{schedule.created_by_name ?? "System default"}</td>
          </tr>
        ))}
      </DataTable>
    </>
  );
}
