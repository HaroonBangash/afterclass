import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { bookings } from "@afterclass/server";
import { PageHeader } from "@/components/ui/primitives";
import { BookingDetail } from "@/features/booking-views";
import { BookingStatus } from "@/features/status";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Booking" };

export default async function TalentBookingPage({ params }: PageProps<"/app/talent/bookings/[id]">) {
  const actor = await requireMember();
  const bookingId = uuidOr404((await params).id);
  const booking = await loadOr404(() => bookings.getBooking(actor, bookingId));
  // The same person can be a buyer elsewhere: send them to the workspace this booking belongs to.
  if (booking.perspective === "buyer") redirect(booking.org_id ? `/app/partner/${booking.org_id}/bookings/${booking.id}` : `/app/student/bookings/${booking.id}`);
  if (booking.perspective !== "talent") notFound();
  return (
    <>
      <PageHeader
        back={{ href: "/app/talent/bookings", label: "Bookings" }}
        eyebrow={`${booking.subject} · for ${booking.buyer_label}${booking.learner_pseudonym ? ` (learner ${booking.learner_pseudonym})` : ""}`}
        title={booking.title}
        actions={<BookingStatus state={booking.state} perspective="talent" />}
      />
      <BookingDetail booking={booking} timezone={actor.timezone} messagesBase="/app/talent/messages" />
    </>
  );
}
