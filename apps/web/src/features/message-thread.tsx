"use client";

/**
 * A conversation thread. The server renders the messages; this component
 * keeps them current by asking the API for anything newer every few seconds
 * while the tab is visible, and posts new messages through a server action.
 */
import { useEffect, useRef, useState } from "react";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog";
import { cx } from "@/lib/format";
import { reportAction, sendMessageAction } from "./actions";

export interface ThreadMessage {
  id: string;
  sender_name: string;
  mine: boolean;
  body: string;
  created_at: string;
  attachments: Array<{ id: string; name: string }>;
}

const POLL_MS = 5000;

function timeLabel(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}

export function MessageThread({ conversationId, initial, canSend }: { conversationId: string; initial: ThreadMessage[]; canSend: boolean }) {
  const [messages, setMessages] = useState(initial);
  const endRef = useRef<HTMLDivElement>(null);
  const latest = useRef(initial[initial.length - 1]?.created_at ?? null);

  // The server re-renders after you send; take its list as the truth.
  const [seenInitial, setSeenInitial] = useState(initial);
  if (seenInitial !== initial) {
    setSeenInitial(initial);
    setMessages(initial);
  }
  useEffect(() => {
    latest.current = initial[initial.length - 1]?.created_at ?? null;
  }, [initial]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const query = latest.current ? `?after=${encodeURIComponent(latest.current)}` : "";
        const response = await fetch(`/api/v1/conversations/${conversationId}${query}`, { headers: { "x-afterclass-client": "web" } });
        if (!response.ok) return;
        const body = (await response.json()) as { data: { messages: ThreadMessage[] } };
        const fresh = body.data.messages;
        if (cancelled || fresh.length === 0) return;
        latest.current = fresh[fresh.length - 1]!.created_at;
        setMessages((current) => {
          const known = new Set(current.map((m) => m.id));
          return [...current, ...fresh.filter((m) => !known.has(m.id))];
        });
      } catch {
        // A missed poll is harmless; the next one catches up.
      }
    };
    const timer = window.setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [conversationId]);

  return (
    <div className="card flex h-[min(70dvh,44rem)] flex-col overflow-hidden">
      <div className="flex-1 space-y-3 overflow-y-auto p-4 sm:p-5" role="log" aria-live="polite" aria-label="Messages">
        {messages.length === 0 ? <p className="py-10 text-center text-muted-ink">No messages yet. Say hello and ask your question.</p> : null}
        {messages.map((message) => (
          <div key={message.id} className={cx("group flex", message.mine ? "justify-end" : "justify-start")}>
            <div className={cx("max-w-[85%] rounded-lg border-[1.5px] border-ink px-3.5 py-2.5 sm:max-w-[70%]", message.mine ? "bg-lime" : "bg-white")}>
              <p className="text-xs font-bold text-muted-ink">
                {message.sender_name} · {timeLabel(message.created_at)}
              </p>
              <p className="mt-1 whitespace-pre-line break-words">{message.body}</p>
              {message.attachments.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm">
                  {message.attachments.map((file) => (
                    <li key={file.id}>
                      <AttachmentLink id={file.id} name={file.name} />
                    </li>
                  ))}
                </ul>
              ) : null}
              {!message.mine ? (
                <div className="mt-1 text-right">
                  <DialogButton label="Report" title="Report this message" size="sm" variant="quiet" className="!min-h-0 !p-0 text-xs underline">
                    <ActionForm action={reportAction} className="space-y-4">
                      <input type="hidden" name="objectType" value="message" />
                      <input type="hidden" name="objectId" value={message.id} />
                      <p className="text-muted-ink">A moderator will see this one message, not the rest of your conversation.</p>
                      <label className="block">
                        <span className="field-label">Reason</span>
                        <select name="reason" required className="input" defaultValue="">
                          <option value="" disabled>
                            Choose a reason
                          </option>
                          <option value="academic_misconduct">Asks for or offers cheating</option>
                          <option value="scam">Scam, spam or off-platform payment</option>
                          <option value="harassment">Harassment or abuse</option>
                          <option value="private_information">Shares private information</option>
                          <option value="other">Something else</option>
                        </select>
                      </label>
                      <SubmitButton pendingLabel="Sending…">Send report</SubmitButton>
                    </ActionForm>
                  </DialogButton>
                </div>
              ) : null}
            </div>
          </div>
        ))}
        <div ref={endRef} />
      </div>
      {canSend ? (
        <ActionForm action={sendMessageAction} resetOnSuccess className="border-t border-line bg-canvas p-3 sm:p-4">
          <input type="hidden" name="conversationId" value={conversationId} />
          <label htmlFor="message-body" className="sr-only">
            Your message
          </label>
          <div className="flex items-end gap-2.5">
            <textarea id="message-body" name="body" required rows={2} maxLength={4000} placeholder="Write a message…" className="input !min-h-[52px] flex-1" />
            <SubmitButton pendingLabel="…">Send</SubmitButton>
          </div>
          <p className="mt-2 text-xs text-muted-ink">Keep payment and contact on AfterClass: it is how your booking stays protected. Never share work for someone else to complete.</p>
        </ActionForm>
      ) : (
        <p className="border-t border-line bg-canvas p-4 text-sm text-muted-ink">This conversation is closed.</p>
      )}
    </div>
  );
}

/** Asks the server for a five-minute download link bound to this account, then opens it. */
function AttachmentLink({ id, name }: { id: string; name: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className="link text-left"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const response = await fetch(`/api/v1/files/${id}/link`, { headers: { "x-afterclass-client": "web" } });
          if (response.ok) {
            const body = (await response.json()) as { data: { url: string } };
            window.location.assign(body.data.url);
          }
        } finally {
          setBusy(false);
        }
      }}
    >
      📎 {name}
    </button>
  );
}
