import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { payments } from "@afterclass/server";
import { PageHeader } from "@/components/ui/primitives";
import { InvoiceDocument } from "@/features/billing-views";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Invoice" };

export default async function PartnerInvoicePage({ params }: PageProps<"/app/partner/[orgId]/invoices/[id]">) {
  const actor = await requireMember();
  const route = await params;
  const org = await getOrg(route.orgId);
  const invoiceId = uuidOr404(route.id);
  const back = { href: `/app/partner/${org.id}/invoices`, label: "Invoices" };
  if (!can(org, "org.billing.view")) {
    return (
      <>
        <PageHeader back={back} title="Invoice" />
        <NotForYourRole org={org} what="Billing" who="Invoices and payment records are for the owner and the billing role." />
      </>
    );
  }
  // The invoice must be one of this organisation's, not merely one the member can see elsewhere.
  const mine = await payments.listInvoices(actor, { orgId: org.id }, { limit: 100 });
  if (!mine.some((item) => item.id === invoiceId)) notFound();
  const invoice = await loadOr404(() => payments.getInvoice(actor, invoiceId));
  return (
    <>
      {/* The document carries the page's one h1, so only a way back sits above it. */}
      <nav aria-label="Back" className="no-print mb-5">
        <Link href={back.href} className="link font-semibold">
          <span aria-hidden>← </span>
          {back.label}
        </Link>
      </nav>
      <InvoiceDocument invoice={invoice} />
    </>
  );
}
