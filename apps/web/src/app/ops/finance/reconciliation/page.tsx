import type { Metadata } from "next";
import Link from "next/link";
import { staffCan } from "@afterclass/core";
import { payments } from "@afterclass/server";
import { ReconciliationResult } from "@/components/ops/client";
import { FinanceHeader } from "@/components/ops/finance";
import { Panel } from "@/components/ops/ui";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { DataTable, EmptyState, StatusPill } from "@/components/ui/primitives";
import { dateTime, money } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { runReconciliationAction } from "../../actions";

export const metadata: Metadata = { title: "Finance · Reconciliation" };

export default async function ReconciliationPage() {
  const actor = await requireStaff("finance.view");
  const runs = await payments.listReconciliationRuns(actor);
  const canRun = staffCan(actor.staffRoles, "finance.reconcile");

  return (
    <>
      <FinanceHeader current="reconciliation" lede="Compares platform payments, refunds and payouts, and the ledger's clearing balance, with the provider's own records." />
      <Panel title="Run a reconciliation" className="mb-6">
        <p className="text-muted-ink">
          The worker also runs this once a day. A run changes nothing: every difference is raised as a{" "}
          <Link href="/ops/finance/exceptions" className="link">
            finance exception
          </Link>{" "}
          for a person to resolve.
        </p>
        {canRun ? (
          <ActionForm action={runReconciliationAction} className="mt-4">
            <SubmitButton pendingLabel="Reconciling…">Reconcile now</SubmitButton>
            <ReconciliationResult />
          </ActionForm>
        ) : (
          <p className="mt-3 text-sm text-muted-ink">Your role can view runs but not start one.</p>
        )}
      </Panel>

      <h2 className="mb-3.5 text-xl font-bold">Recent runs</h2>
      {runs.length === 0 ? (
        <EmptyState title="No reconciliation has been run yet" />
      ) : (
        <DataTable
          caption="Reconciliation runs"
          columns={[
            { label: "Run" },
            { label: "Result" },
            { label: "Payments", align: "right" },
            { label: "Refunds", align: "right" },
            { label: "Payouts", align: "right" },
            { label: "Ledger clearing", align: "right" },
            { label: "Provider balance", align: "right" },
          ]}
        >
          {runs.map((run) => (
            <tr key={run.id}>
              <td className="whitespace-nowrap">
                {dateTime(run.created_at)}
                <span className="block text-xs text-muted-ink">{run.provider} provider</span>
              </td>
              <td>{run.mismatches === 0 ? <StatusPill tone="positive">All agree</StatusPill> : <StatusPill tone="danger">{`${run.mismatches} mismatch${run.mismatches === 1 ? "" : "es"}`}</StatusPill>}</td>
              <td className="text-right tabular-nums">{run.checked_payments}</td>
              <td className="text-right tabular-nums">{run.checked_refunds}</td>
              <td className="text-right tabular-nums">{run.checked_transfers}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(run.ledger_clearing_minor)}</td>
              <td className="whitespace-nowrap text-right tabular-nums">{money(run.provider_balance_minor)}</td>
            </tr>
          ))}
        </DataTable>
      )}
    </>
  );
}
