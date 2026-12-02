import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Blocks } from "@/components/marketing/blocks";
import { Wrap } from "@/components/marketing/parts";
import { ButtonLink } from "@/components/ui/primitives";
import { HELP_ARTICLES, HELP_CATEGORIES, getHelpArticle } from "@/content/help";

/**
 * These pages are fully prerendered for every known slug. Awaiting `params` at the top (rather than
 * behind a Suspense fallback) keeps a real HTTP 404 for unknown slugs, so instant-navigation
 * validation, which cannot know the slug list is complete, is switched off for this segment.
 */
export const instant = false;

export function generateStaticParams() {
  return HELP_ARTICLES.map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: PageProps<"/help/[slug]">): Promise<Metadata> {
  const article = getHelpArticle((await params).slug);
  if (!article) return { title: "Help article not found", robots: { index: false } };
  return { title: `${article.title} — Help`, description: article.summary, alternates: { canonical: `/help/${article.slug}` } };
}

export default async function HelpArticlePage({ params }: PageProps<"/help/[slug]">) {
  const article = getHelpArticle((await params).slug);
  if (!article) notFound();
  const category = HELP_CATEGORIES.find((item) => item.id === article.category)!;
  const related = HELP_ARTICLES.filter((item) => item.category === article.category && item.slug !== article.slug);
  return (
    <Wrap className="py-10 sm:py-14">
      <nav aria-label="Breadcrumb" className="text-sm">
        <ol className="flex flex-wrap items-center gap-2 text-muted-ink">
          <li>
            <Link href="/help" className="link no-underline hover:underline">
              Help centre
            </Link>
          </li>
          <li aria-hidden>/</li>
          <li>
            <Link href={`/help#${category.id}`} className="link no-underline hover:underline">
              {category.title}
            </Link>
          </li>
        </ol>
      </nav>
      <div className="mt-6 grid gap-10 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <article>
          <h1 className="max-w-3xl text-[2rem] font-bold leading-tight sm:text-[2.6rem]">{article.title}</h1>
          <p className="mb-8 mt-3 max-w-reading text-lg text-muted-ink">{article.summary}</p>
          <Blocks blocks={article.body} />
          <div className="mt-10 max-w-reading rounded-lg border border-line bg-white p-5">
            <p className="font-bold">Did this not answer it?</p>
            <p className="mt-1 text-muted-ink">Members can open a support ticket from their workspace. Otherwise, send us a message.</p>
            <div className="mt-4 flex flex-wrap gap-3">
              <ButtonLink href="/app/support" variant="secondary" size="sm">
                Open a support ticket
              </ButtonLink>
              <ButtonLink href="/contact" variant="quiet" size="sm">
                Contact us
              </ButtonLink>
            </div>
          </div>
        </article>
        {related.length > 0 ? (
          <aside aria-label={`More in ${category.title}`} className="lg:sticky lg:top-24 lg:self-start">
            <div className="rounded-lg border border-line bg-white p-5">
              <p className="eyebrow text-muted-ink">More in {category.title}</p>
              <ul className="mt-3 space-y-2.5 text-[0.9375rem]">
                {related.map((item) => (
                  <li key={item.slug}>
                    <Link href={`/help/${item.slug}`} className="font-semibold text-ink no-underline hover:underline">
                      {item.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </aside>
        ) : null}
      </div>
    </Wrap>
  );
}
