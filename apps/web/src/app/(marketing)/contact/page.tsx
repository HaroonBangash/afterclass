import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Chat, Sticker } from "@/components/brand/brand";
import { ContactForm } from "@/components/marketing/contact-form";
import { Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { sendContactMessage } from "./actions";

export const metadata: Metadata = {
  title: "Contact AfterClass",
  description: "Send AfterClass a message about learning support, becoming an expert, partner organisations, press, safety or your data. Members get faster help through in-app support.",
  alternates: { canonical: "/contact" },
};

export default function ContactPage(props: PageProps<"/contact">) {
  return (
    <Wrap className="grid gap-10 py-12 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div>
        <p className="eyebrow text-grape-deep">Contact</p>
        <h1 className="mt-3 text-[2.4rem] font-bold leading-[1.03] tracking-[-0.03em] sm:text-[3.25rem]">
          Say <span className="squiggle">hello</span>
        </h1>
        <p className="mt-5 text-lg text-muted-ink">A question, an idea, something we have got wrong? Write to us and a person will reply by email.</p>

        <div className="mt-8 rounded-xl border-[1.5px] border-ink bg-lime p-6">
          <h2 className="font-display text-lg font-bold">Already a member? There is a faster way.</h2>
          <p className="mt-2">
            Open a support ticket from your workspace. We can see which booking you mean without you having to explain, and the whole conversation stays in one thread.
          </p>
          <ButtonLink href="/app/support" variant="secondary" size="sm" className="mt-4">
            Go to in-app support
          </ButtonLink>
        </div>

        <dl className="mt-8 space-y-5">
          <div>
            <dt className="font-bold">Looking for an answer right now?</dt>
            <dd className="mt-1 text-muted-ink">
              Try the{" "}
              <Link href="/faq" className="link">
                FAQ
              </Link>{" "}
              or the{" "}
              <Link href="/help" className="link">
                help centre
              </Link>
              .
            </dd>
          </div>
          <div>
            <dt className="font-bold">Reporting something in the community?</dt>
            <dd className="mt-1 text-muted-ink">Use the Report button on the post, reply or message itself. It goes straight to a moderator with the context they need.</dd>
          </div>
          <div>
            <dt className="font-bold">Is someone in immediate danger?</dt>
            <dd className="mt-1 text-muted-ink">Contact your local emergency services first. We are not an emergency service.</dd>
          </div>
        </dl>
        <div aria-hidden className="relative mt-10 hidden h-28 lg:block">
          <Chat className="h-24 w-auto -rotate-6" />
          <Sticker color="peach" tilt={5} className="absolute left-28 top-10">
            Write to us
          </Sticker>
        </div>
      </div>

      <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 shadow-sticker sm:p-8 lg:self-start">
        <h2 className="text-2xl font-bold">Send us a message</h2>
        <p className="mb-6 mt-1.5 text-muted-ink">We use your details only to reply to you.</p>
        <Suspense fallback={<ContactForm action={sendContactMessage} />}>
          <ContactFormWithTopic searchParams={props.searchParams} />
        </Suspense>
        <p className="mt-6 border-t border-line pt-5 text-sm text-muted-ink">
          We cannot help with completing assessed work, exams or anything else covered by our{" "}
          <Link href="/academic-integrity" className="link">
            Academic Integrity Policy
          </Link>
          . See the{" "}
          <Link href="/privacy" className="link">
            draft Privacy Policy
          </Link>{" "}
          for how messages are handled.
        </p>
      </div>
    </Wrap>
  );
}

/** `?topic=project` (from the Solutions page) preselects the topic. */
async function ContactFormWithTopic({ searchParams }: { searchParams: PageProps<"/contact">["searchParams"] }) {
  const topic = (await searchParams).topic;
  return <ContactForm action={sendContactMessage} defaultTopic={typeof topic === "string" ? topic : undefined} />;
}
