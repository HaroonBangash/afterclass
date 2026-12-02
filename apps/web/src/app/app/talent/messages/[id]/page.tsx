import type { Metadata } from "next";
import { Conversation } from "@/features/message-pages";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Conversation" };

export default async function TalentConversationPage({ params }: PageProps<"/app/talent/messages/[id]">) {
  const actor = await requireMember();
  return <Conversation actor={actor} conversationId={(await params).id} basePath="/app/talent/messages" bookingBase="/app/talent/bookings" />;
}
