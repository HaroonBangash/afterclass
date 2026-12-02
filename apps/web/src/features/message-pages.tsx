/**
 * Inbox and conversation pages, shared by the student, talent and partner
 * workspaces. The server decides which conversations the member can see.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { AppError } from "@afterclass/core";
import { messaging, type Actor } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui/primitives";
import { dateTime, isUuid } from "@/lib/format";
import { MessageThread } from "./message-thread";

export async function Inbox({ actor, basePath, orgId, emptyAction }: { actor: Actor; basePath: string; orgId?: string; emptyAction?: React.ReactNode }) {
  const conversations = await messaging.listConversations(actor, { orgId }, { limit: 50 });
  return (
    <>
      <PageHeader title="Messages" lede="Conversations with the people you are working with. Every thread belongs to a proposal or a booking." />
      {conversations.length === 0 ? (
        <EmptyState title="No conversations yet" mark="✉" action={emptyAction}>
          A conversation opens when you ask a question about a proposal, or when a booking is made.
        </EmptyState>
      ) : (
        <ul className="space-y-2.5">
          {conversations.map((conversation) => (
            <li key={conversation.id}>
              <Link href={`${basePath}/${conversation.id}`} className="card flex items-start justify-between gap-4 p-4 no-underline hover:border-ink">
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-bold">
                    {conversation.counterpart}
                    {conversation.unread > 0 ? (
                      <span className="rounded-full bg-peach px-2 py-0.5 text-xs font-bold">
                        {conversation.unread} new<span className="sr-only"> messages</span>
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-sm text-muted-ink">{conversation.subject}</p>
                  {conversation.last_message_preview ? <p className="mt-1 truncate text-[0.9375rem]">{conversation.last_message_preview}</p> : null}
                </div>
                <span className="shrink-0 text-sm text-muted-ink">{conversation.last_message_at ? dateTime(conversation.last_message_at) : "No messages"}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export async function Conversation({ actor, conversationId, basePath, bookingBase }: { actor: Actor; conversationId: string; basePath: string; bookingBase: string }) {
  if (!isUuid(conversationId)) notFound();
  let view: Awaited<ReturnType<typeof messaging.getConversation>>;
  try {
    view = await messaging.getConversation(actor, conversationId);
  } catch (error) {
    if (error instanceof AppError && (error.code === "NOT_FOUND" || error.code === "FORBIDDEN")) notFound();
    throw error;
  }
  return (
    <>
      <PageHeader
        back={{ href: basePath, label: "All messages" }}
        title={view.counterpart}
        lede={view.subject}
        actions={
          view.booking_id ? (
            <ButtonLink href={`${bookingBase}/${view.booking_id}`} variant="secondary" size="sm">
              View booking
            </ButtonLink>
          ) : null
        }
      />
      <MessageThread
        conversationId={view.id}
        canSend={view.can_send}
        initial={view.messages.map((m) => ({ id: m.id, sender_name: m.sender_name, mine: m.mine, body: m.body, created_at: m.created_at, attachments: m.attachments.map((a) => ({ id: a.id, name: a.name })) }))}
      />
    </>
  );
}
