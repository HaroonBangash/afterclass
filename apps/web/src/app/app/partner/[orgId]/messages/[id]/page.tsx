import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/primitives";
import { Conversation } from "@/features/message-pages";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Conversation" };

export default async function PartnerConversationPage({ params }: PageProps<"/app/partner/[orgId]/messages/[id]">) {
  const actor = await requireMember();
  const route = await params;
  const org = await getOrg(route.orgId);
  const base = `/app/partner/${org.id}`;
  if (!can(org, "org.messages")) {
    return (
      <>
        <PageHeader back={{ href: base, label: "Overview" }} title="Conversation" />
        <NotForYourRole org={org} what="Messaging specialists" who="Conversations can include details of a learner's needs, so they are limited to the owner and coordinators." />
      </>
    );
  }
  return <Conversation actor={actor} conversationId={route.id} basePath={`${base}/messages`} bookingBase={`${base}/bookings`} />;
}
