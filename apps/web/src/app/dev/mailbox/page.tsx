import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { connection } from "next/server";
import { loadConfig, q } from "@afterclass/server";
import { Logo } from "@/components/brand/brand";
import { PageSkeleton } from "@/components/ui/primitives";
import { dateTime } from "@/lib/format";

export const metadata: Metadata = { title: "Development mailbox", robots: { index: false, follow: false } };

/**
 * Local development only. Shows the emails the console mail adapter "sent",
 * so sign-up and reset links can be followed without an email service.
 * Returns 404 in production, where the dev mailbox is always disabled.
 */
export default function DevMailboxPage() {
  return (
    <main id="main" className="mx-auto max-w-3xl px-5 py-10">
      <Logo />
      <h1 className="mt-6 text-3xl font-bold">Development mailbox</h1>
      <p className="mt-2 text-muted-ink">Outgoing email captured locally. Nothing here was delivered to a real inbox.</p>
      <Suspense fallback={<PageSkeleton />}>
        <Messages />
      </Suspense>
    </main>
  );
}

function linkify(text: string) {
  return text.split(/(https?:\/\/[^\s]+)/g).map((part, index) =>
    /^https?:\/\//.test(part) ? (
      <a key={index} href={part} className="link break-all">
        {part}
      </a>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

async function Messages() {
  await connection();
  if (!loadConfig().mail.devMailbox) notFound();
  const messages = await q<{ id: number; to_email: string; subject: string; body: string; template: string; created_at: string }>(
    "SELECT id, to_email, subject, body, template, created_at FROM dev_mailbox ORDER BY id DESC LIMIT 40",
  );
  if (messages.length === 0) {
    return <p className="mt-8 rounded-lg border border-dashed border-line-strong bg-white p-8 text-center text-muted-ink">No email has been sent yet.</p>;
  }
  return (
    <ul className="mt-8 space-y-4">
      {messages.map((message) => (
        <li key={message.id} className="card p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold">{message.subject}</h2>
            <span className="text-sm text-muted-ink">{dateTime(message.created_at)}</span>
          </div>
          <p className="mt-1 text-sm text-muted-ink">
            To {message.to_email} · template <code>{message.template}</code>
          </p>
          <p className="mt-3 whitespace-pre-line text-[0.9375rem]">{linkify(message.body)}</p>
        </li>
      ))}
    </ul>
  );
}
