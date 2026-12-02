import type { InvoiceView } from "@afterclass/api-client";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Card, Divider, EmptyState, ErrorState, LoadingState, MoneyRow, Row, Screen, Segmented, Sheet, StatusPill, Txt } from "@/components/ui";
import { api } from "@/lib/api";
import { labelise, money, when } from "@/lib/format";
import { useQuery } from "@/lib/query";

const KIND: Record<string, string> = { buyer_receipt: "Receipt", org_invoice: "Invoice", talent_statement: "Earnings statement", credit_note: "Credit note" };

/** Payment history and documents: receipts for students, invoices for an organisation (with ?orgId=). */
export default function Payments() {
  const { orgId } = useLocalSearchParams<{ orgId?: string }>();
  const [view, setView] = useState<"documents" | "payments">("documents");
  const [open, setOpen] = useState<InvoiceView | null>(null);
  const invoices = useQuery(() => api.payments.invoices({ orgId: orgId || undefined, limit: 50 }), [orgId]);
  const payments = useQuery(() => api.payments.history({ orgId: orgId || undefined, limit: 50 }), [orgId]);
  const query = view === "documents" ? invoices : payments;

  return (
    <>
      <Stack.Screen options={{ title: orgId ? "Invoices and payments" : "Payments and receipts" }} />
      <Screen
        refreshing={query.refreshing}
        onRefresh={() => {
          void invoices.refresh();
          void payments.reload();
        }}
      >
        <Segmented
          options={[
            { value: "documents", label: orgId ? "Invoices" : "Receipts" },
            { value: "payments", label: "Payments" },
          ]}
          value={view}
          onChange={setView}
        />
        <Txt variant="small" muted>
          Payments are simulated during the pilot: no real money has moved. Documents show the amounts exactly as they would be charged.
        </Txt>
        {query.data === undefined ? (
          query.error ? (
            <ErrorState error={query.error} onRetry={() => void query.refresh()} />
          ) : (
            <LoadingState />
          )
        ) : view === "documents" ? (
          (invoices.data ?? []).length === 0 ? (
            <EmptyState doodle="calendar" title="No documents yet" body="A receipt or invoice is issued as soon as a payment is confirmed." />
          ) : (
            (invoices.data ?? []).map((invoice) => (
              <Card key={invoice.id} onPress={() => setOpen(invoice)} accessibilityLabel={`${KIND[invoice.kind] ?? invoice.kind} ${invoice.number}`}>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="caption">{(KIND[invoice.kind] ?? invoice.kind).toUpperCase()}</Txt>
                  <Txt variant="caption">{invoice.number}</Txt>
                </Row>
                <Txt variant="bodyStrong" numberOfLines={2}>
                  {invoice.booking_title}
                </Txt>
                <Row style={{ justifyContent: "space-between" }}>
                  <Txt variant="small" muted>
                    {when(invoice.issued_at)}
                  </Txt>
                  <Txt variant="bodyStrong">{money(invoice.total_minor, invoice.currency)}</Txt>
                </Row>
              </Card>
            ))
          )
        ) : (payments.data ?? []).length === 0 ? (
          <EmptyState doodle="calendar" title="No payments yet" />
        ) : (
          (payments.data ?? []).map((payment) => (
            <Card key={payment.id} onPress={() => router.push(`/bookings/${payment.booking_id}`)} accessibilityLabel={`Payment for ${payment.booking_title}`}>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>
                  {payment.booking_title}
                </Txt>
                <StatusPill label={labelise(payment.state)} tone={payment.state === "captured" ? "positive" : payment.state === "failed" ? "danger" : payment.state.includes("refund") ? "warning" : "info"} />
              </Row>
              <Row style={{ justifyContent: "space-between" }}>
                <Txt variant="small" muted>
                  {when(payment.captured_at ?? payment.created_at)} · {payment.provider === "simulated" ? "Simulated provider" : payment.provider}
                </Txt>
                <Txt variant="smallStrong">{money(payment.amount_minor, payment.currency)}</Txt>
              </Row>
              {payment.refunded_minor > 0 ? <Txt variant="small">Refunded {money(payment.refunded_minor, payment.currency)}</Txt> : null}
            </Card>
          ))
        )}
      </Screen>
      <Sheet visible={open !== null} onClose={() => setOpen(null)} title={open ? `${KIND[open.kind] ?? open.kind} ${open.number}` : ""}>
        {open ? (
          <>
            <Txt variant="small" muted>
              Issued {when(open.issued_at)}
              {typeof open.billed_to.name === "string" ? ` to ${open.billed_to.name}` : ""}
            </Txt>
            <Txt variant="bodyStrong">{open.booking_title}</Txt>
            {open.lines.map((line, index) => (
              <MoneyRow key={index} label={line.description} amount={money(line.amount_minor, open.currency)} />
            ))}
            {open.tax_minor > 0 ? <MoneyRow label="Tax" amount={money(open.tax_minor, open.currency)} /> : null}
            <Divider />
            <MoneyRow label="Total" amount={money(open.total_minor, open.currency)} strong />
            <Txt variant="small" muted>
              Tax treatment is not yet confirmed for the pilot; no tax is charged. A printable version is available on the website.
            </Txt>
          </>
        ) : null}
      </Sheet>
    </>
  );
}
