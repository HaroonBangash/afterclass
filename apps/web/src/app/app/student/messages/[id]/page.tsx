import type { Metadata } from "next";
import { Conversation } from "@/features/message-pages";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Conversation" };

export default async function StudentConversationPage({ params }: PageProps<"/app/student/messages/[id]">) {
  const actor = await requireMember();
  return <Conversation actor={actor} conversationId={(await params).id} basePath="/app/student/messages" bookingBase="/app/student/bookings" />;
}
