import type { Metadata } from "next";
import { ButtonLink, PageHeader } from "@/components/ui/primitives";
import { Inbox } from "@/features/message-pages";
import { NotForYourRole, can, getOrg } from "@/features/partner/org";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };

export default async function PartnerMessagesPage({ params }: PageProps<"/app/partner/[orgId]/messages">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  if (!can(org, "org.messages")) {
    return (
      <>
        <PageHeader title="Messages" />
        <NotForYourRole org={org} what="Messaging specialists" who="Conversations can include details of a learner's needs, so they are limited to the owner and coordinators." />
      </>
    );
  }
  return <Inbox actor={actor} basePath={`${base}/messages`} orgId={org.id} emptyAction={<ButtonLink href={`${base}/requests`}>See requests</ButtonLink>} />;
}
