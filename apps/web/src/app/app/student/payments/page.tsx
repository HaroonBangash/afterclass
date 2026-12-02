import type { Metadata } from "next";
import { payments } from "@afterclass/server";
import { Notice, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { InvoiceTable, PaymentHistoryTable } from "@/features/billing-views";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Payments" };

export default async function StudentPaymentsPage() {
  const actor = await requireMember();
  const [history, invoices] = await Promise.all([payments.listPaymentHistory(actor, {}, { limit: 50 }), payments.listInvoices(actor, {}, { limit: 50 })]);
  return (
    <>
      <PageHeader title="Payments" lede="Everything you have paid, with a receipt for each payment and a credit note for each refund." />
      <Notice tone="warning" title="Payments are in test mode" className="mb-8">
        AfterClass is not taking real payments yet. Checkout uses a simulated provider, so the amounts below are records of test transactions only.
      </Notice>
      <section aria-labelledby="history" className="mb-10">
        <SectionHeading id="history">Payment history</SectionHeading>
        <PaymentHistoryTable items={history} bookingBase="/app/student/bookings" />
      </section>
      <section aria-labelledby="documents">
        <SectionHeading id="documents">Receipts and credit notes</SectionHeading>
        <InvoiceTable items={invoices} basePath="/app/student/payments" />
      </section>
    </>
  );
}
