import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink, Notice } from "@/components/ui/primitives";

export const metadata: Metadata = { title: "Check your email", robots: { index: false } };

const devMailbox = process.env.NODE_ENV !== "production";

export default function CheckEmailPage() {
  return (
    <>
      <h1 className="text-[2rem] font-bold">Check your inbox</h1>
      <p className="mt-3 text-muted-ink">
        We have sent a message to the address you gave us. Open it and confirm your email to post requests, join discussions and book sessions.
      </p>
      <p className="mt-3 text-muted-ink">The link works once and expires in 48 hours. If nothing arrives in a few minutes, check your spam folder.</p>
      {devMailbox ? (
        <Notice tone="warning" title="Local development" className="mt-6">
          No email service is connected. Open the{" "}
          <Link href="/dev/mailbox" className="link">
            development mailbox
          </Link>{" "}
          to follow the link.
        </Notice>
      ) : null}
      <div className="mt-8 flex flex-wrap gap-3">
        <ButtonLink href="/login">Go to sign in</ButtonLink>
        <ButtonLink href="/" variant="secondary">
          Back to home
        </ButtonLink>
      </div>
    </>
  );
}
