import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/primitives";
import { Inbox } from "@/features/message-pages";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };

export default async function StudentMessagesPage() {
  const actor = await requireMember();
  return <Inbox actor={actor} basePath="/app/student/messages" emptyAction={<ButtonLink href="/app/student/requests">See my requests</ButtonLink>} />;
}
