import type { Metadata } from "next";
import { organisations, payments } from "@afterclass/server";
import { Card, EmptyState, Notice, PageHeader, SectionHeading, Stat } from "@/components/ui/primitives";
import { InvoiceTable, PaymentHistoryTable } from "@/features/billing-views";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { BarList } from "@/features/talent/bar-list";
import { money, pluralise } from "@/lib/format";
import { tryLoad } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Invoices and spending" };

const monthLabel = (month: string): string => {
  const [year, number] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year ?? 1970, (number ?? 1) - 1, 1)));
};

export default async function PartnerInvoicesPage({ params }: PageProps<"/app/partner/[orgId]/invoices">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  const canBilling = can(org, "org.billing.view");
  const canReports = can(org, "org.reports.view");

  if (!canBilling && !canReports) {
    return (
      <>
        <PageHeader title="Invoices and spending" />
        <NotForYourRole org={org} what="Billing" who="Invoices and payment records are for the owner and the billing role." />
      </>
    );
  }

  const [history, invoices, spending] = await Promise.all([
    canBilling ? payments.listPaymentHistory(actor, { orgId: org.id }, { limit: 50 }) : Promise.resolve(null),
    canBilling ? payments.listInvoices(actor, { orgId: org.id }, { limit: 50 }) : Promise.resolve(null),
    canReports ? tryLoad(() => organisations.getOrgSpending(actor, org.id)) : Promise.resolve(null),
  ]);
  const total = spending ? spending.byMonth.reduce((sum, row) => sum + Number(row.spend_minor), 0) : 0;
  const paidBookings = spending ? spending.byMonth.reduce((sum, row) => sum + row.bookings, 0) : 0;

  return (
    <>
      <PageHeader title="Invoices and spending" lede="What the organisation has paid, an invoice for each payment and a credit note for each refund." />
      <Notice tone="warning" title="Payments are in test mode" className="mb-8">
        AfterClass is not taking real payments yet. Checkout uses a simulated provider, so the amounts below are records of test transactions only.
      </Notice>

      {spending ? (
        <section aria-labelledby="spending" className="mb-10">
          <SectionHeading id="spending">Spending</SectionHeading>
          {spending.byMonth.length === 0 ? (
            <EmptyState title="No spending yet" mark="£">
              Once a booking has been paid for, spending by month and by subject appears here.
            </EmptyState>
          ) : (
            <>
              <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <Stat label="Paid, after refunds" value={money(total)} tone="lime" />
                <Stat label="Payments" value={paidBookings} hint={pluralise(spending.bySubject.length, "subject")} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <h3 className="mb-3 font-display text-lg font-bold">By month</h3>
                  <BarList
                    caption="Spending by month"
                    items={spending.byMonth.map((row) => ({
                      label: monthLabel(row.month),
                      value: Number(row.spend_minor),
                      display: money(Number(row.spend_minor)),
                      hint: pluralise(row.bookings, "payment"),
                    }))}
                  />
                </Card>
                <Card>
                  <h3 className="mb-3 font-display text-lg font-bold">By subject</h3>
                  <BarList
                    caption="Spending by subject"
                    tone="blue"
                    items={spending.bySubject.map((row) => ({
                      label: row.subject,
                      value: Number(row.spend_minor),
                      display: money(Number(row.spend_minor)),
                      hint: pluralise(row.bookings, "payment"),
                    }))}
                  />
                </Card>
              </div>
            </>
          )}
        </section>
      ) : null}

      {history && invoices ? (
        <>
          <section aria-labelledby="documents" className="mb-10">
            <SectionHeading id="documents">Invoices and credit notes</SectionHeading>
            <InvoiceTable items={invoices} basePath={`${base}/invoices`} />
          </section>
          <section aria-labelledby="history">
            <SectionHeading id="history">Payment history</SectionHeading>
            <PaymentHistoryTable items={history} bookingBase={`${base}/bookings`} />
          </section>
        </>
      ) : (
        <Notice tone="info" title="Invoices are not part of your role">
          Your role can see spending totals. Invoices and payment records are for the owner and the billing role.
        </Notice>
      )}
    </>
  );
}
