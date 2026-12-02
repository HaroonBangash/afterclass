import type { Metadata } from "next";
import { ButtonLink } from "@/components/ui/primitives";
import { Inbox } from "@/features/message-pages";
import { ensureTalentProfile } from "@/features/talent/gate";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Messages" };

export default async function TalentMessagesPage() {
  const actor = await requireMember();
  ensureTalentProfile(actor);
  return <Inbox actor={actor} basePath="/app/talent/messages" emptyAction={<ButtonLink href="/app/talent/proposals">See my proposals</ButtonLink>} />;
}
