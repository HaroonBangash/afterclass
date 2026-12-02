import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { bookings } from "@afterclass/server";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { BookingDetail } from "@/features/booking-views";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { BookingStatus } from "@/features/status";
import { param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Booking" };

export default async function PartnerBookingPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/bookings/[id]">) {
  const actor = await requireMember();
  const route = await params;
  const org = await getOrg(route.orgId);
  const bookingId = uuidOr404(route.id);
  const base = `/app/partner/${org.id}`;
  if (!can(org, "org.bookings.view")) {
    return (
      <>
        <PageHeader back={{ href: base, label: "Overview" }} title="Booking" />
        <NotForYourRole org={org} what="Bookings" who="Bookings include what a learner is working on, so the billing role sees invoices and payments instead." />
      </>
    );
  }
  const query = await searchParams;
  const booking = await loadOr404(() => bookings.getBooking(actor, bookingId));
  if (booking.perspective === "talent") redirect(`/app/talent/bookings/${booking.id}`);
  // A booking that belongs to another organisation, or to the member personally, is not found under this one.
  if (booking.org_id !== org.id) notFound();
  const payment = param(query.payment);
  return (
    <>
      <PageHeader
        back={{ href: `${base}/bookings`, label: "Bookings" }}
        eyebrow={`${booking.subject} · with ${booking.talent_name}`}
        title={booking.title}
        actions={<BookingStatus state={booking.state} perspective="buyer" />}
      />
      {param(query.selected) ? (
        <Notice tone="positive" title="Proposal chosen" className="mb-5">
          The scope and price are now fixed. {can(org, "org.pay") ? "Pay below to confirm the booking." : "The owner, a coordinator or the billing contact pays to confirm the booking."}
        </Notice>
      ) : null}
      {payment === "confirming" && booking.state === "awaiting_payment" ? (
        <Notice tone="info" title="Confirming the payment" className="mb-5">
          The payment provider is confirming the payment. Refresh this page in a moment.
        </Notice>
      ) : null}
      {payment === "confirming" && booking.state !== "awaiting_payment" ? (
        <Notice tone="positive" title="Payment confirmed" className="mb-5">
          The invoice is under Invoices. Next, agree a session time with the specialist.
        </Notice>
      ) : null}
      {payment === "declined" ? (
        <Notice tone="danger" title="Payment declined" className="mb-5">
          Nothing was charged and the booking is not confirmed. You can try again below.
        </Notice>
      ) : null}
      <BookingDetail booking={booking} timezone={actor.timezone} messagesBase={`${base}/messages`} requestHref={`${base}/requests/${booking.request_id}`} />
    </>
  );
}
