import type { Metadata } from "next";
import Link from "next/link";
import { support } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, SectionHeading, StatusPill } from "@/components/ui/primitives";
import { date } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Help and support" };

const STATUS: Record<string, ["info" | "warning" | "positive" | "neutral", string]> = {
  open: ["info", "With our team"],
  waiting_on_member: ["warning", "Waiting for your reply"],
  resolved: ["positive", "Resolved"],
  closed: ["neutral", "Closed"],
};

export default async function SupportPage() {
  const actor = await requireMember();
  const tickets = await support.listMyTickets(actor);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Help and support"
        lede="Real people read every request. For anything about a booking, payment or safety, start here."
        actions={<ButtonLink href="/app/support/new">Contact support</ButtonLink>}
      />

      <div className="mb-10 grid gap-3 sm:grid-cols-3">
        {[
          { href: "/help", title: "Help centre", detail: "Guides on requests, bookings, payments and more." },
          { href: "/faq", title: "Frequently asked questions", detail: "Quick answers to common questions." },
          { href: "/academic-integrity", title: "What we can help with", detail: "The line between support and doing the work for you." },
        ].map((item) => (
          <Link key={item.href} href={item.href} className="card block p-4 no-underline hover:border-ink">
            <p className="font-bold">{item.title} →</p>
            <p className="mt-1 text-sm text-muted-ink">{item.detail}</p>
          </Link>
        ))}
      </div>

      <section aria-labelledby="tickets">
        <SectionHeading id="tickets">Your support requests</SectionHeading>
        {tickets.length === 0 ? (
          <EmptyState title="No support requests" mark="?" action={<ButtonLink href="/app/support/new">Contact support</ButtonLink>}>
            If something is not working or does not feel right, tell us.
          </EmptyState>
        ) : (
          <ul className="space-y-2.5">
            {tickets.map((ticket) => {
              const [tone, label] = STATUS[ticket.status] ?? ["neutral", ticket.status];
              return (
                <li key={ticket.id}>
                  <Link href={`/app/support/${ticket.id}`} className="card flex flex-wrap items-center justify-between gap-3 p-4 no-underline hover:border-ink">
                    <span>
                      <span className="block font-bold">{ticket.subject}</span>
                      <span className="text-sm text-muted-ink">
                        {ticket.reference} · opened {date(ticket.created_at)}
                      </span>
                    </span>
                    <StatusPill tone={tone}>{label}</StatusPill>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
