import type { Metadata } from "next";
import { bookings } from "@afterclass/server";
import { ButtonLink, PageHeader, TabLinks } from "@/components/ui/primitives";
import { BookingEmpty, BookingList } from "@/features/booking-views";
import { TalentStatusBanner, ensureTalentProfile } from "@/features/talent/gate";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Bookings" };

const ACTIVE = ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"];
const PAST = ["completed", "cancelled"];

export default async function TalentBookingsPage({ searchParams }: PageProps<"/app/talent/bookings">) {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const tab = param((await searchParams).tab) === "past" ? "past" : "active";
  const items = await bookings.listBookings(actor, { as: "talent" }, { states: tab === "past" ? PAST : ACTIVE }, { limit: 50 });
  return (
    <>
      <PageHeader title="Bookings" lede="Sessions you are teaching: what was agreed, what happens next and what you will earn." />
      <TalentStatusBanner status={status} className="mb-6" />
      <TabLinks
        label="Booking filters"
        current={tab}
        tabs={[
          { key: "active", label: "Active", href: "/app/talent/bookings" },
          { key: "past", label: "Past", href: "/app/talent/bookings?tab=past" },
        ]}
      />
      <BookingList
        items={items}
        basePath="/app/talent/bookings"
        perspective="talent"
        empty={
          <BookingEmpty action={tab === "active" && status === "approved" ? <ButtonLink href="/app/talent/opportunities">Find opportunities</ButtonLink> : undefined}>
            {tab === "active" ? "A booking appears here when a buyer chooses one of your proposals. Wait for payment to be confirmed before you start." : "Completed and cancelled bookings are kept here."}
          </BookingEmpty>
        }
      />
    </>
  );
}
