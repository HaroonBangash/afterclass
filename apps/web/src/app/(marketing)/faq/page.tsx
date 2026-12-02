import type { Metadata } from "next";
import Link from "next/link";
import { Chat } from "@/components/brand/brand";
import { Inline } from "@/components/marketing/blocks";
import { JsonLd, PageIntro, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { blocksToText } from "@/content/blocks";
import { FAQ } from "@/content/faq";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description: "Straight answers about AfterClass for students, experts and partner organisations: what help is allowed, fees, payments, refunds, safety, verification and your data.",
  alternates: { canonical: "/faq" },
};

export default function FaqPage() {
  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: FAQ.flatMap((group) =>
            group.items.map((item) => ({
              "@type": "Question",
              name: item.q,
              acceptedAnswer: { "@type": "Answer", text: blocksToText([{ type: "p", text: item.a }]) },
            })),
          ),
        }}
      />
      <PageIntro eyebrow="Questions" title="Frequently asked questions" lede="Straight answers. Where something is still a proposal rather than settled, we say so." art={<Chat className="h-36 w-auto" />} />

      <Wrap className="grid gap-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Question groups" className="lg:sticky lg:top-24 lg:self-start">
          <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {FAQ.map((group) => (
              <li key={group.id}>
                <a href={`#${group.id}`} className="inline-flex min-h-[44px] items-center rounded-md px-3 font-semibold text-ink no-underline hover:bg-lavender lg:w-full">
                  {group.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="space-y-12">
          {FAQ.map((group) => (
            <section key={group.id} id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24">
              <h2 id={`${group.id}-title`} className="text-2xl font-bold sm:text-[1.75rem]">
                {group.title}
              </h2>
              <div className="mt-4 divide-y divide-line border-y border-line">
                {group.items.map((item) => (
                  <details key={item.q} className="group">
                    <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-4 py-3.5 font-display text-lg font-bold [&::-webkit-details-marker]:hidden">
                      <span>{item.q}</span>
                      <span aria-hidden className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border-[1.5px] border-ink bg-lime text-lg leading-none transition-transform group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="max-w-reading pb-5 text-[1.0625rem] leading-relaxed text-muted-ink">
                      <Inline text={item.a} />
                    </p>
                  </details>
                ))}
              </div>
            </section>
          ))}

          <div className="grid gap-5 rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
            <div>
              <h2 className="text-xl font-bold">Still not sure?</h2>
              <p className="mt-1.5 text-muted-ink">
                The{" "}
                <Link href="/help" className="link">
                  help centre
                </Link>{" "}
                has step-by-step articles, or you can send us a message.
              </p>
            </div>
            <ButtonLink href="/contact" variant="secondary">
              Contact us
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}
