import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { bookings } from "@afterclass/server";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { BookingDetail } from "@/features/booking-views";
import { BookingStatus } from "@/features/status";
import { param } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Booking" };

export default async function StudentBookingPage({ params, searchParams }: PageProps<"/app/student/bookings/[id]">) {
  const actor = await requireMember();
  const bookingId = uuidOr404((await params).id);
  const query = await searchParams;
  const booking = await loadOr404(() => bookings.getBooking(actor, bookingId));
  if (booking.perspective === "talent") redirect(`/app/talent/bookings/${booking.id}`);
  if (booking.org_id) redirect(`/app/partner/${booking.org_id}/bookings/${booking.id}`);
  const payment = param(query.payment);
  return (
    <>
      <PageHeader
        back={{ href: "/app/student/bookings", label: "Bookings" }}
        eyebrow={`${booking.subject} · with ${booking.talent_name}`}
        title={booking.title}
        actions={<BookingStatus state={booking.state} perspective="buyer" />}
      />
      {param(query.selected) ? (
        <Notice tone="positive" title="Proposal chosen" className="mb-5">
          Your scope and price are now fixed. Pay below to confirm the booking.
        </Notice>
      ) : null}
      {payment === "confirming" && booking.state === "awaiting_payment" ? (
        <Notice tone="info" title="Confirming your payment" className="mb-5">
          The payment provider is confirming your payment. Refresh this page in a moment.
        </Notice>
      ) : null}
      {payment === "confirming" && booking.state !== "awaiting_payment" ? (
        <Notice tone="positive" title="Payment confirmed" className="mb-5">
          Your receipt is under Payments. Next, agree a session time.
        </Notice>
      ) : null}
      {payment === "declined" ? (
        <Notice tone="danger" title="Payment declined" className="mb-5">
          Nothing was charged and your booking is not confirmed. You can try again below.
        </Notice>
      ) : null}
      <BookingDetail booking={booking} timezone={actor.timezone} messagesBase="/app/student/messages" requestHref={`/app/student/requests/${booking.request_id}`} />
    </>
  );
}
