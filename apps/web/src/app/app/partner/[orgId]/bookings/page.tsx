import type { Metadata } from "next";
import { bookings } from "@afterclass/server";
import { ButtonLink, PageHeader, TabLinks } from "@/components/ui/primitives";
import { BookingEmpty, BookingList } from "@/features/booking-views";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Bookings" };

const ACTIVE = ["awaiting_payment", "confirmed", "scheduled", "in_progress", "completion_pending", "disputed"];
const PAST = ["completed", "cancelled"];

export default async function PartnerBookingsPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/bookings">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  if (!can(org, "org.bookings.view")) {
    return (
      <>
        <PageHeader title="Bookings" />
        <NotForYourRole org={org} what="Bookings" who="Bookings include what a learner is working on, so the billing role sees invoices and payments instead." />
      </>
    );
  }
  const tab = param((await searchParams).tab) === "past" ? "past" : "active";
  const items = await bookings.listBookings(actor, { as: "partner", orgId: org.id }, { states: tab === "past" ? PAST : ACTIVE }, { limit: 50 });
  return (
    <>
      <PageHeader title="Bookings" lede="Sessions arranged for your learners: what is agreed for each, what has been paid, and what happens next." />
      <TabLinks
        label="Booking filters"
        current={tab}
        tabs={[
          { key: "active", label: "Active", href: `${base}/bookings` },
          { key: "past", label: "Past", href: `${base}/bookings?tab=past` },
        ]}
      />
      <BookingList
        items={items}
        basePath={`${base}/bookings`}
        perspective="buyer"
        empty={
          <BookingEmpty action={tab === "active" ? <ButtonLink href={`${base}/requests`}>See requests</ButtonLink> : undefined}>
            {tab === "active" ? "A booking is created when the organisation chooses a proposal on one of its requests." : "Completed and cancelled bookings are kept here with their invoices."}
          </BookingEmpty>
        }
      />
    </>
  );
}
