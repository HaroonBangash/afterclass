import type { Metadata } from "next";
import Link from "next/link";
import { Books, Sticker } from "@/components/brand/brand";
import { PageIntro, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { GUIDES } from "@/content/guides";

export const metadata: Metadata = {
  title: "Learning resources",
  description:
    "Free, original study guides from AfterClass: reading regression output, debugging for beginners, structuring paragraphs, Harvard referencing, planning revision and getting more from tutoring.",
  alternates: { canonical: "/resources" },
};

const ACCENT = { lime: "bg-lime", peach: "bg-peach", blue: "bg-blue", lavender: "bg-lavender" } as const;

export default function ResourcesPage() {
  const [lead, ...rest] = GUIDES;
  const areas = [...new Set(GUIDES.map((guide) => guide.area))];
  return (
    <>
      <PageIntro
        eyebrow="AfterClass Learn"
        title="Short guides for the things nobody quite explained"
        lede="Free to read, no account needed. Each one teaches a method you can reuse, with invented practice examples. None of them is a model answer to anything."
        art={
          <div className="relative">
            <Books className="h-40 w-auto" />
            <Sticker color="lime" tilt={6} className="absolute -right-8 top-0">
              Free to read
            </Sticker>
          </div>
        }
      />

      <Wrap as="section">
        {lead ? (
          <Link
            href={`/resources/${lead.slug}`}
            className={`group grid gap-6 rounded-xl border-[1.5px] border-ink p-6 no-underline transition-transform hover:-translate-y-0.5 sm:p-9 md:grid-cols-[minmax(0,1fr)_auto] md:items-end ${ACCENT[lead.accent]}`}
          >
            <div className="max-w-2xl">
              <p className="eyebrow">
                Start here · {lead.area} · {lead.minutes} minute read
              </p>
              <h2 className="mt-3 text-[1.75rem] font-bold leading-tight sm:text-[2.4rem]">{lead.title}</h2>
              <p className="mt-3 text-lg">{lead.summary}</p>
            </div>
            <span className="font-bold underline decoration-2 underline-offset-4 group-hover:no-underline">Read the guide →</span>
          </Link>
        ) : null}

        <ul className="mt-4 divide-y divide-line border-y border-line">
          {rest.map((guide) => (
            <li key={guide.slug}>
              <Link href={`/resources/${guide.slug}`} className="group grid gap-x-6 gap-y-2 py-6 no-underline sm:grid-cols-[1.25rem_minmax(0,1fr)_auto] sm:items-baseline">
                <span aria-hidden className={`hidden h-4 w-4 translate-y-0.5 rotate-6 rounded-sm border-[1.5px] border-ink sm:block ${ACCENT[guide.accent]}`} />
                <span>
                  <span className="block font-display text-xl font-bold group-hover:underline">{guide.title}</span>
                  <span className="mt-1 block max-w-2xl text-muted-ink">{guide.summary}</span>
                </span>
                <span className="text-sm font-semibold text-muted-ink">
                  {guide.area} · {guide.minutes} min
                </span>
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-muted-ink">
          {GUIDES.length} guides so far, across {areas.length} areas. More follow as AfterClass Learn grows; workshops and longer courses are planned for later.
        </p>
      </Wrap>

      <Wrap as="section" className="pt-14">
        <div className="grid gap-6 rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-9 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold">Want to talk it through with someone?</h2>
            <p className="mt-2 text-muted-ink">
              Ask in a subject community for free, or work through it one-to-one with a verified expert. Members also share guides and checklists of their own in the community.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/community" variant="lime">
              Visit the community
            </ButtonLink>
            <ButtonLink href="/explore" variant="secondary">
              Find an expert
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}
