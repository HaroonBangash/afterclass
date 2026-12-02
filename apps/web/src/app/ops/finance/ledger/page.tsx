import type { Metadata } from "next";
import Link from "next/link";
import { payments } from "@afterclass/server";
import { FinanceHeader } from "@/components/ops/finance";
import { TablePanel, hrefWith, humanise, pageSlice, paging, type SearchParams } from "@/components/ops/ui";
import { DataTable, Notice, Pagination } from "@/components/ui/primitives";
import { dateTime, isUuid, money, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Finance · Ledger" };

const KIND_LABEL: Record<string, string> = { asset: "Asset", liability: "Liability", income: "Income", expense: "Expense" };

export default async function LedgerPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("finance.view");
  const query = await searchParams;
  const bookingId = isUuid(param(query.booking)) ? param(query.booking) : undefined;
  const { page, limit, offset } = paging(query, 20);
  const [summary, journal] = await Promise.all([payments.getLedgerSummary(actor), payments.listJournal(actor, { bookingId }, { limit, offset })]);
  const { items, hasMore } = pageSlice(journal, 20);
  const totalDebit = summary.accounts.reduce((sum, account) => sum + account.debit_minor, 0);
  const totalCredit = summary.accounts.reduce((sum, account) => sum + account.credit_minor, 0);

  return (
    <>
      <FinanceHeader current="ledger" lede="The append-only double-entry record of every capture, refund and payout. Corrections are new entries, never edits." />
      {summary.balanced ? (
        <Notice tone="positive" title="The ledger balances" className="mb-5">
          Total debits equal total credits across {summary.entries} journal {summary.entries === 1 ? "entry" : "entries"}.
        </Notice>
      ) : (
        <Notice tone="danger" title="The ledger does NOT balance" className="mb-5">
          Total debits and credits differ. This should be impossible through the application: stop releasing payouts and investigate immediately.
        </Notice>
      )}

      <TablePanel title="Trial balance" className="mb-6">
          <table className="w-full min-w-[40rem] border-collapse text-left text-[0.9375rem]">
            <caption className="sr-only">Trial balance by ledger account</caption>
            <thead>
              <tr className="border-y border-line bg-grape-wash">
                <th scope="col" className="px-5 py-2.5 text-sm font-bold text-muted-ink">
                  Account
                </th>
                <th scope="col" className="px-4 py-2.5 text-sm font-bold text-muted-ink">
                  Type
                </th>
                <th scope="col" className="px-4 py-2.5 text-right text-sm font-bold text-muted-ink">
                  Debits
                </th>
                <th scope="col" className="px-4 py-2.5 text-right text-sm font-bold text-muted-ink">
                  Credits
                </th>
                <th scope="col" className="px-5 py-2.5 text-right text-sm font-bold text-muted-ink">
                  Balance
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {summary.accounts.map((account) => (
                <tr key={account.code}>
                  <th scope="row" className="px-5 py-2.5 font-semibold">
                    {account.name}
                    <span className="block text-xs font-normal text-muted-ink">{account.code}</span>
                  </th>
                  <td className="px-4 py-2.5">{KIND_LABEL[account.kind] ?? account.kind}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(account.debit_minor)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{money(account.credit_minor)}</td>
                  <td className="px-5 py-2.5 text-right font-bold tabular-nums">{money(account.balance_minor)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-[1.5px] border-ink font-bold">
                <th scope="row" colSpan={2} className="px-5 py-2.5 text-left">
                  Totals
                </th>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(totalDebit)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{money(totalCredit)}</td>
                <td className="px-5 py-2.5 text-right">{summary.balanced ? "✓ Balanced" : "× Out of balance"}</td>
              </tr>
            </tfoot>
          </table>
      </TablePanel>
      <p className="-mt-3 mb-6 text-sm text-muted-ink">
        An operational ledger, not a statement of revenue. Finance maps platform fee clearing to earned revenue and tax once the tax treatment is approved.
      </p>

      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold">Journal {bookingId ? "for one booking" : ""}</h2>
        {bookingId ? (
          <Link href="/ops/finance/ledger" className="link text-sm">
            Show all entries
          </Link>
        ) : null}
      </div>
      {items.length === 0 ? (
        <p className="text-muted-ink">No journal entries yet.</p>
      ) : (
        <DataTable caption="Journal entries" columns={[{ label: "Posted" }, { label: "Entry" }, { label: "Account" }, { label: "Debit", align: "right" }, { label: "Credit", align: "right" }]}>
          {items.flatMap((entry) =>
            (entry.lines ?? []).map((line, index, lines) => (
              // A heavier rule closes each entry so its lines read as one group.
              <tr key={`${entry.id}-${index}`} className={index === lines.length - 1 ? "!border-b-[1.5px] !border-line-strong" : "!border-b-0"}>
                <td className="whitespace-nowrap">{index === 0 ? dateTime(entry.posted_at) : ""}</td>
                <td>
                  {index === 0 ? (
                    <>
                      <span className="font-semibold">{humanise(entry.kind)}</span>
                      {entry.memo ? <span className="block text-sm text-muted-ink">{entry.memo}</span> : null}
                      {entry.booking_id && !bookingId ? (
                        <Link href={hrefWith("/ops/finance/ledger", {}, { booking: entry.booking_id })} className="link text-sm">
                          This booking only
                        </Link>
                      ) : null}
                    </>
                  ) : null}
                </td>
                <td>{line.account}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{line.debit_minor > 0 ? money(line.debit_minor, entry.currency) : ""}</td>
                <td className="whitespace-nowrap text-right tabular-nums">{line.credit_minor > 0 ? money(line.credit_minor, entry.currency) : ""}</td>
              </tr>
            )),
          )}
        </DataTable>
      )}
      <Pagination page={page} hasMore={hasMore} hrefFor={(next) => hrefWith("/ops/finance/ledger", { booking: bookingId }, { page: next })} />
    </>
  );
}
