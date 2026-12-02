import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatDate } from "@afterclass/core";
import { BlockContents, Blocks } from "@/components/marketing/blocks";
import { JsonLd, Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { GUIDES, getGuide } from "@/content/guides";

/**
 * These pages are fully prerendered for every known slug. Awaiting `params` at the top (rather than
 * behind a Suspense fallback) keeps a real HTTP 404 for unknown slugs, so instant-navigation
 * validation, which cannot know the slug list is complete, is switched off for this segment.
 */
export const instant = false;

export function generateStaticParams() {
  return GUIDES.map((guide) => ({ slug: guide.slug }));
}

export async function generateMetadata({ params }: PageProps<"/resources/[slug]">): Promise<Metadata> {
  const guide = getGuide((await params).slug);
  if (!guide) return { title: "Guide not found", robots: { index: false } };
  return {
    title: guide.title,
    description: guide.summary,
    alternates: { canonical: `/resources/${guide.slug}` },
    openGraph: { type: "article", title: guide.title, description: guide.summary },
  };
}

const ACCENT = { lime: "bg-lime", peach: "bg-peach", blue: "bg-blue", lavender: "bg-lavender" } as const;

export default async function GuidePage({ params }: PageProps<"/resources/[slug]">) {
  const guide = getGuide((await params).slug);
  if (!guide) notFound();
  const others = GUIDES.filter((item) => item.slug !== guide.slug).slice(0, 3);
  return (
    <article>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Article",
          headline: guide.title,
          description: guide.summary,
          dateModified: guide.updated,
          datePublished: guide.updated,
          author: { "@type": "Organization", name: "AfterClass" },
          publisher: { "@type": "Organization", name: "AfterClass" },
          articleSection: guide.area,
        }}
      />
      <header className={`border-b-[1.5px] border-ink ${ACCENT[guide.accent]}`}>
        <Wrap className="py-10 sm:py-14">
          <Link href="/resources" className="inline-flex items-center gap-1 text-sm font-bold text-ink underline decoration-2 underline-offset-4 hover:no-underline">
            <span aria-hidden>←</span> All learning resources
          </Link>
          <p className="eyebrow mt-6">
            {guide.area} · {guide.minutes} minute read
          </p>
          <h1 className="mt-3 max-w-3xl text-[2.1rem] font-bold leading-[1.06] tracking-[-0.03em] sm:text-[3rem]">{guide.title}</h1>
          <p className="mt-4 max-w-2xl text-lg">{guide.summary}</p>
          <p className="mt-4 text-sm font-semibold">Written by the AfterClass team · Updated {formatDate(`${guide.updated}T00:00:00Z`)}</p>
        </Wrap>
      </header>

      <Wrap className="grid gap-10 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <Blocks blocks={guide.body} />
        <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
          <BlockContents blocks={guide.body} label="In this guide" />
          <div className="rounded-lg border-[1.5px] border-ink bg-white p-5">
            <p className="font-display font-bold">Prefer to talk it through?</p>
            <p className="mt-1.5 text-[0.9375rem] text-muted-ink">A verified expert can work through practice examples with you, at your pace.</p>
            <ButtonLink href={guide.subject ? `/explore?subject=${guide.subject}` : "/explore"} size="sm" className="mt-4">
              Find an expert
            </ButtonLink>
          </div>
        </aside>
      </Wrap>

      <Wrap as="section" className="border-t border-line pt-10">
        <h2 className="text-2xl font-bold">More guides</h2>
        <ul className="mt-5 grid gap-4 md:grid-cols-3">
          {others.map((item) => (
            <li key={item.slug}>
              <Link href={`/resources/${item.slug}`} className="card block h-full p-5 no-underline hover:border-ink">
                <p className="eyebrow text-grape-deep">{item.area}</p>
                <p className="mt-2 font-display text-lg font-bold leading-snug">{item.title}</p>
                <p className="mt-2 text-sm text-muted-ink">{item.minutes} minute read</p>
              </Link>
            </li>
          ))}
        </ul>
      </Wrap>
    </article>
  );
}
