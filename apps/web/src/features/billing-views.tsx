/**
 * Payment history, receipts and invoices, shared by the student and partner workspaces.
 */
import Link from "next/link";
import type { payments } from "@afterclass/server";
import { Logo } from "@/components/brand/brand";
import { DataTable, EmptyState } from "@/components/ui/primitives";
import { date, money } from "@/lib/format";
import { PaymentStatus } from "./status";
import { PrintButton } from "./print-button";

const KIND_LABEL: Record<string, string> = {
  buyer_receipt: "Receipt",
  org_invoice: "Invoice",
  talent_statement: "Earnings statement",
  credit_note: "Credit note",
};

export function PaymentHistoryTable({ items, bookingBase }: { items: payments.PaymentHistoryItem[]; bookingBase: string }) {
  if (items.length === 0) {
    return (
      <EmptyState title="No payments yet" mark="£">
        Payments appear here when you pay for a booking.
      </EmptyState>
    );
  }
  return (
    <DataTable caption="Payment history" columns={[{ label: "Date" }, { label: "Booking" }, { label: "Status" }, { label: "Amount", align: "right" }, { label: "Refunded", align: "right" }]}>
      {items.map((payment) => (
        <tr key={payment.id}>
          <td className="whitespace-nowrap">{date(payment.captured_at ?? payment.created_at)}</td>
          <td>
            <Link href={`${bookingBase}/${payment.booking_id}`} className="link">
              {payment.booking_title}
            </Link>
            {payment.provider === "simulated" ? <span className="ml-2 text-xs font-bold text-muted-ink">(simulated)</span> : null}
          </td>
          <td>
            <PaymentStatus state={payment.state} />
          </td>
          <td className="text-right font-semibold">{money(payment.amount_minor, payment.currency)}</td>
          <td className="text-right">{payment.refunded_minor > 0 ? money(payment.refunded_minor, payment.currency) : "—"}</td>
        </tr>
      ))}
    </DataTable>
  );
}

export function InvoiceTable({ items, basePath }: { items: payments.InvoiceView[]; basePath: string }) {
  if (items.length === 0) {
    return (
      <EmptyState title="No documents yet" mark="≡">
        Receipts, invoices and credit notes are issued automatically when a payment or refund is confirmed.
      </EmptyState>
    );
  }
  return (
    <DataTable caption="Receipts and invoices" columns={[{ label: "Number" }, { label: "Type" }, { label: "For" }, { label: "Issued" }, { label: "Total", align: "right" }]}>
      {items.map((invoice) => (
        <tr key={invoice.id}>
          <td className="whitespace-nowrap">
            <Link href={`${basePath}/${invoice.id}`} className="link">
              {invoice.number}
            </Link>
          </td>
          <td>{KIND_LABEL[invoice.kind] ?? invoice.kind}</td>
          <td>{invoice.booking_title}</td>
          <td className="whitespace-nowrap">{date(invoice.issued_at)}</td>
          <td className="text-right font-semibold">{money(invoice.total_minor, invoice.currency)}</td>
        </tr>
      ))}
    </DataTable>
  );
}

/** A printable document. "Save as PDF" from the browser's print dialog produces the file. */
export function InvoiceDocument({ invoice }: { invoice: payments.InvoiceView }) {
  const billedTo = invoice.billed_to as { name?: string; email?: string; address?: string; vat_number?: string };
  return (
    <article className="card mx-auto max-w-2xl p-6 sm:p-10">
      <header className="flex flex-wrap items-start justify-between gap-6 border-b-[1.5px] border-ink pb-6">
        <div>
          <Logo href={null} />
          <p className="mt-2 text-sm text-muted-ink">Student life is better together.</p>
        </div>
        <div className="text-right">
          <h1 className="text-2xl font-bold">{KIND_LABEL[invoice.kind] ?? "Document"}</h1>
          <p className="mt-1 font-mono text-sm">{invoice.number}</p>
          <p className="text-sm text-muted-ink">Issued {date(invoice.issued_at)}</p>
        </div>
      </header>

      <div className="mt-6 grid gap-6 sm:grid-cols-2">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted-ink">{invoice.kind === "talent_statement" ? "Paid to" : "Billed to"}</h2>
          <p className="mt-1 font-bold">{billedTo.name ?? "—"}</p>
          {billedTo.address ? <p className="whitespace-pre-line text-sm">{billedTo.address}</p> : null}
          {billedTo.email ? <p className="text-sm">{billedTo.email}</p> : null}
          {billedTo.vat_number ? <p className="text-sm">VAT no. {billedTo.vat_number}</p> : null}
        </div>
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted-ink">For</h2>
          <p className="mt-1">{invoice.booking_title}</p>
        </div>
      </div>

      <table className="mt-8 w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-ink">
            <th scope="col" className="py-2 text-sm font-bold">
              Description
            </th>
            <th scope="col" className="py-2 text-right text-sm font-bold">
              Amount
            </th>
          </tr>
        </thead>
        <tbody>
          {invoice.lines.map((line, index) => (
            <tr key={index} className="border-b border-line">
              <td className="py-3 pr-4">{line.description}</td>
              <td className="whitespace-nowrap py-3 text-right font-semibold">{money(line.amount_minor, invoice.currency)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {invoice.tax_minor > 0 ? (
            <tr>
              <th scope="row" className="py-2 text-right font-semibold">
                Tax
              </th>
              <td className="py-2 text-right">{money(invoice.tax_minor, invoice.currency)}</td>
            </tr>
          ) : null}
          <tr>
            <th scope="row" className="py-3 text-right text-lg font-bold">
              Total
            </th>
            <td className="py-3 text-right font-display text-xl font-bold">{money(invoice.total_minor, invoice.currency)}</td>
          </tr>
        </tfoot>
      </table>

      <p className="mt-6 rounded-md bg-warning-soft p-3 text-sm text-warning-ink">
        Test environment: this document records a <strong>simulated</strong> payment. No money moved. Tax treatment has not been finalised, so no tax is shown.
      </p>
      <div className="no-print mt-6">
        <PrintButton />
      </div>
    </article>
  );
}
