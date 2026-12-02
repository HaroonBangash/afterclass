import { SimulatedProviderNotice } from "@/components/ops/ui";
import { PageHeader, TabLinks } from "@/components/ui/primitives";

const TABS = [
  { key: "transactions", label: "Transactions", href: "/ops/finance" },
  { key: "payouts", label: "Payouts", href: "/ops/finance/payouts" },
  { key: "exceptions", label: "Exceptions", href: "/ops/finance/exceptions" },
  { key: "ledger", label: "Ledger", href: "/ops/finance/ledger" },
  { key: "reconciliation", label: "Reconciliation", href: "/ops/finance/reconciliation" },
  { key: "commission", label: "Commission", href: "/ops/finance/commission" },
];

/** Shared header for the finance area: title, the simulated-provider warning and the section tabs. */
export function FinanceHeader({ current, lede }: { current: string; lede: string }) {
  return (
    <>
      <PageHeader title="Finance" lede={lede} />
      <SimulatedProviderNotice />
      <TabLinks tabs={TABS} current={current} label="Finance sections" />
    </>
  );
}
