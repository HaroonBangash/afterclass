import type { Metadata } from "next";
import { bookings } from "@afterclass/server";
import { ButtonLink, PageHeader, TabLinks } from "@/components/ui/primitives";
import { BookingEmpty, BookingList } from "@/features/booking-views";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Bookings" };

const ACTIVE = ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"];
const PAST = ["completed", "cancelled"];

export default async function StudentBookingsPage({ searchParams }: PageProps<"/app/student/bookings">) {
  const actor = await requireMember();
  const tab = param((await searchParams).tab) === "past" ? "past" : "active";
  const items = await bookings.listBookings(actor, { as: "student" }, { states: tab === "past" ? PAST : ACTIVE }, { limit: 50 });
  return (
    <>
      <PageHeader title="Bookings" lede="Your sessions, what is agreed for each, and what happens next." />
      <TabLinks
        label="Booking filters"
        current={tab}
        tabs={[
          { key: "active", label: "Active", href: "/app/student/bookings" },
          { key: "past", label: "Past", href: "/app/student/bookings?tab=past" },
        ]}
      />
      <BookingList
        items={items}
        basePath="/app/student/bookings"
        perspective="buyer"
        empty={
          <BookingEmpty action={tab === "active" ? <ButtonLink href="/app/student/requests">See my requests</ButtonLink> : undefined}>
            {tab === "active" ? "A booking is created when you choose a proposal on one of your requests." : "Completed and cancelled bookings are kept here with their receipts."}
          </BookingEmpty>
        }
      />
    </>
  );
}
