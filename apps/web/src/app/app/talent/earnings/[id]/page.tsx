import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { payments } from "@afterclass/server";
import { InvoiceDocument } from "@/features/billing-views";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Earnings statement" };

export default async function TalentStatementPage({ params }: PageProps<"/app/talent/earnings/[id]">) {
  const actor = await requireMember();
  const invoiceId = uuidOr404((await params).id);
  const invoice = await loadOr404(() => payments.getInvoice(actor, invoiceId));
  if (invoice.kind !== "talent_statement") notFound();
  return (
    <>
      {/* The document carries the page's one h1, so only a way back sits above it. */}
      <nav aria-label="Back" className="no-print mb-5">
        <Link href="/app/talent/earnings" className="link font-semibold">
          <span aria-hidden>← </span>Earnings
        </Link>
      </nav>
      <InvoiceDocument invoice={invoice} />
    </>
  );
}
