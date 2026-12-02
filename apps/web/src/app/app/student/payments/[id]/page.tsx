import type { Metadata } from "next";
import { payments } from "@afterclass/server";
import Link from "next/link";
import { InvoiceDocument } from "@/features/billing-views";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Receipt" };

export default async function StudentReceiptPage({ params }: PageProps<"/app/student/payments/[id]">) {
  const actor = await requireMember();
  const invoice = await loadOr404(async () => payments.getInvoice(actor, uuidOr404((await params).id)));
  return (
    <>
      {/* The document carries the page's one h1, so only a way back sits above it. */}
      <nav aria-label="Back" className="no-print mb-5">
        <Link href="/app/student/payments" className="link font-semibold">
          <span aria-hidden>← </span>Payments
        </Link>
      </nav>
      <InvoiceDocument invoice={invoice} />
    </>
  );
}
