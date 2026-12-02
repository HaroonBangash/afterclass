import type { Metadata } from "next";
import { support } from "@afterclass/server";
import { ActionForm, SubmitButton, TextArea } from "@/components/ui/form";
import { Notice, PageHeader, StatusPill } from "@/components/ui/primitives";
import { replyToTicketAction } from "@/features/actions";
import { cx, dateTime } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Support request" };

export default async function TicketPage({ params }: PageProps<"/app/support/[id]">) {
  const actor = await requireMember();
  const ticket = await loadOr404(async () => support.getTicket(actor, uuidOr404((await params).id)));
  const open = ticket.status !== "closed";
  return (
    <div className="max-w-3xl">
      <PageHeader
        back={{ href: "/app/support", label: "Help and support" }}
        eyebrow={ticket.reference}
        title={ticket.subject}
        actions={
          <StatusPill tone={ticket.status === "waiting_on_member" ? "warning" : ticket.status === "resolved" ? "positive" : ticket.status === "closed" ? "neutral" : "info"}>
            {ticket.status === "waiting_on_member" ? "Waiting for your reply" : ticket.status === "open" ? "With our team" : ticket.status === "resolved" ? "Resolved" : "Closed"}
          </StatusPill>
        }
      />
      <ol className="space-y-3">
        {ticket.messages.map((message) => (
          <li key={message.id} className={cx("rounded-lg border-[1.5px] border-ink p-4", message.from_staff ? "bg-blue-soft" : "bg-white")}>
            <p className="text-sm font-bold">
              {message.from_staff ? "AfterClass support" : message.author_name}
              <span className="font-normal text-muted-ink"> · {dateTime(message.created_at, actor.timezone)}</span>
            </p>
            <p className="mt-1.5 whitespace-pre-line break-words">{message.body}</p>
          </li>
        ))}
      </ol>
      {open ? (
        <ActionForm action={replyToTicketAction} className="mt-6 space-y-3" resetOnSuccess>
          <input type="hidden" name="ticketId" value={ticket.id} />
          <TextArea name="body" label="Reply" required rows={4} maxLength={4000} />
          <SubmitButton pendingLabel="Sending…">Send reply</SubmitButton>
        </ActionForm>
      ) : (
        <Notice tone="neutral" className="mt-6">
          This request is closed. Open a new one if you still need help.
        </Notice>
      )}
    </div>
  );
}
