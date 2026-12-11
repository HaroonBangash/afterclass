import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SUPPORT_CATEGORIES, staffCan } from "@afterclass/core";
import { support } from "@afterclass/server";
import { Panel, StatePill, humanise, load } from "@/components/ops/ui";
import { ActionForm, Checkbox, Select, SubmitButton, TextArea } from "@/components/ui/form";
import { DefinitionList, Notice, PageHeader } from "@/components/ui/primitives";
import { cx, dateTime, isUuid } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { replyTicketAction, updateTicketAction } from "../../actions";

export const metadata: Metadata = { title: "Support ticket" };

export default async function TicketPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireStaff("support.handle");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const ticket = await load(support.getTicket(actor, id));
  const closed = ticket.status === "closed";

  return (
    <>
      <PageHeader
        back={{ href: "/ops/support", label: "Support tickets" }}
        eyebrow={`${ticket.reference} · ${SUPPORT_CATEGORIES.find((c) => c.value === ticket.category)?.label ?? ticket.category}`}
        title={ticket.subject}
        actions={
          <>
            {ticket.priority !== "normal" ? <StatePill state={ticket.priority} label={`${humanise(ticket.priority)} priority`} /> : null}
            <StatePill state={ticket.status === "open" ? "pending" : ticket.status} label={ticket.status === "open" ? "Waiting on us" : humanise(ticket.status)} />
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Panel title="Conversation">
            <ol className="space-y-3">
              {ticket.messages.map((message) => (
                <li
                  key={message.id}
                  className={cx(
                    "rounded-lg border px-4 py-3",
                    message.internal ? "border-[#6B5417] bg-warning-soft" : message.from_staff ? "border-line bg-grape-wash" : "border-line bg-white",
                  )}
                >
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
                    <span className="font-bold">{message.author_name}</span>
                    {message.internal ? <span className="font-bold text-warning-ink">Internal note — not visible to the member</span> : null}
                    <span className="text-muted-ink">{dateTime(message.created_at)}</span>
                  </p>
                  <p className="mt-1.5 whitespace-pre-line break-words">{message.body}</p>
                </li>
              ))}
            </ol>
          </Panel>

          {closed ? (
            <Notice tone="info" title="This ticket is closed">
              Reopen it from the panel on the right to reply.
            </Notice>
          ) : (
            <Panel title="Reply">
              <ActionForm action={replyTicketAction} className="space-y-4" resetOnSuccess>
                <input type="hidden" name="id" value={ticket.id} />
                <TextArea name="body" label="Message" rows={5} required hint="Never ask for a password, card details or a verification code." />
                <Checkbox name="internal" label="Internal note" hint="Staff only. The member is not notified and never sees it." />
                <SubmitButton pendingLabel="Sending…">Send</SubmitButton>
              </ActionForm>
            </Panel>
          )}
        </div>

        <div className="space-y-5">
          <Panel title="Details">
            <DefinitionList
              items={[
                { term: "From", value: ticket.requester_name },
                { term: "Owner", value: ticket.assigned_to_name ?? "Unassigned" },
                { term: "Opened", value: dateTime(ticket.created_at) },
                { term: "Last update", value: dateTime(ticket.updated_at) },
                ...(ticket.booking_id && staffCan(actor.staffRoles, "bookings.view")
                  ? [
                      {
                        term: "Booking",
                        value: (
                          <Link href={`/ops/bookings/${ticket.booking_id}`} className="link">
                            Open the linked booking
                          </Link>
                        ),
                      },
                    ]
                  : []),
              ]}
            />
          </Panel>
          <Panel title="Manage">
            <ActionForm action={updateTicketAction} className="space-y-4">
              <input type="hidden" name="id" value={ticket.id} />
              <Select
                name="status"
                label="Status"
                required
                defaultValue={ticket.status}
                options={[
                  { value: "open", label: "Waiting on us" },
                  { value: "waiting_on_member", label: "Waiting on the member" },
                  { value: "resolved", label: "Resolved" },
                  { value: "closed", label: "Closed" },
                ]}
              />
              <Select
                name="priority"
                label="Priority"
                required
                defaultValue={ticket.priority}
                options={[
                  { value: "normal", label: "Normal" },
                  { value: "high", label: "High" },
                  { value: "urgent", label: "Urgent" },
                ]}
              />
              <Checkbox name="assignToMe" label="Assign this ticket to me" />
              <SubmitButton variant="secondary" pendingLabel="Saving…">
                Save
              </SubmitButton>
            </ActionForm>
          </Panel>
        </div>
      </div>
    </>
  );
}
