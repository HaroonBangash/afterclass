import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageIntro, Wrap } from "@/components/marketing/parts";
import { ButtonLink, EmptyState } from "@/components/ui/primitives";
import { HELP_ARTICLES, HELP_CATEGORIES, searchHelp, type HelpArticle } from "@/content/help";
import { param, pluralise } from "@/lib/format";

export const metadata: Metadata = {
  title: "Help centre",
  description: "Step-by-step help for AfterClass: accounts, learning requests, proposals, bookings, payments and refunds, becoming an expert, partner organisations, community safety and your data.",
  alternates: { canonical: "/help" },
};

const TONES = ["bg-lime", "bg-peach", "bg-blue", "bg-lavender"];

export default function HelpPage(props: PageProps<"/help">) {
  return (
    <>
      <PageIntro tone="lavender" eyebrow="Help centre" title="How can we help?" lede="Short, step-by-step articles. Search for a word, or browse by topic." narrow />
      <Wrap className="py-10">
        {/* The search box and results read the query string, so they stream; the full list is the fallback. */}
        <Suspense fallback={<Browse query="" articles={HELP_ARTICLES} />}>
          <Results searchParams={props.searchParams} />
        </Suspense>
      </Wrap>

      <Wrap as="section">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border-[1.5px] border-ink bg-lime p-6 sm:p-7">
            <h2 className="text-xl font-bold">Already a member?</h2>
            <p className="mt-2">Open a support ticket from your workspace. It keeps the whole conversation in one thread and can be linked to a booking.</p>
            <ButtonLink href="/app/support" variant="secondary" className="mt-4">
              Go to support
            </ButtonLink>
          </div>
          <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 sm:p-7">
            <h2 className="text-xl font-bold">Not signed up yet?</h2>
            <p className="mt-2 text-muted-ink">
              Send us a message, or check the{" "}
              <Link href="/faq" className="link">
                frequently asked questions
              </Link>
              .
            </p>
            <ButtonLink href="/contact" variant="secondary" className="mt-4">
              Contact us
            </ButtonLink>
          </div>
        </div>
      </Wrap>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/help">["searchParams"] }) {
  const query = (param((await searchParams).q) ?? "").slice(0, 80);
  return <Browse query={query} articles={query ? searchHelp(query) : HELP_ARTICLES} />;
}

function ArticleLink({ article }: { article: HelpArticle }) {
  return (
    <Link href={`/help/${article.slug}`} className="group block py-3.5 no-underline">
      <span className="block font-bold group-hover:underline">{article.title}</span>
      <span className="mt-0.5 block text-[0.9375rem] text-muted-ink">{article.summary}</span>
    </Link>
  );
}

function Browse({ query, articles }: { query: string; articles: HelpArticle[] }) {
  return (
    <>
      <form method="get" action="/help" role="search" className="flex max-w-2xl flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor="help-q" className="field-label">
            Search help articles
          </label>
          <input id="help-q" name="q" type="search" defaultValue={query} placeholder="For example refund, invitation, two-step" className="input" maxLength={80} />
        </div>
        <button type="submit" className="btn btn-primary">
          Search
        </button>
        {query ? (
          <Link href="/help" className="btn btn-quiet">
            Clear
          </Link>
        ) : null}
      </form>

      {query ? (
        <section aria-labelledby="results" className="mt-9">
          <h2 id="results" role="status" className="text-xl font-bold">
            {articles.length === 0 ? `No articles mention “${query}”` : `${pluralise(articles.length, "article")} for “${query}”`}
          </h2>
          {articles.length === 0 ? (
            <div className="mt-5">
              <EmptyState title="Try a different word" mark="?" action={<ButtonLink href="/contact">Ask us directly</ButtonLink>}>
                Search looks for every word you type. A single keyword such as &ldquo;refund&rdquo; or &ldquo;password&rdquo; usually works best.
              </EmptyState>
            </div>
          ) : (
            <ul className="mt-3 max-w-3xl divide-y divide-line border-y border-line">
              {articles.map((article) => (
                <li key={article.slug}>
                  <ArticleLink article={article} />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <div className="mt-10 grid gap-x-10 gap-y-10 md:grid-cols-2">
          {HELP_CATEGORIES.map((category, index) => {
            const items = articles.filter((article) => article.category === category.id);
            if (items.length === 0) return null;
            return (
              <section key={category.id} id={category.id} aria-labelledby={`${category.id}-title`} className="scroll-mt-24">
                <div className="flex items-start gap-3.5">
                  <span aria-hidden className={`mt-1 h-6 w-6 shrink-0 rounded-sm border-[1.5px] border-ink ${TONES[index % TONES.length]} ${index % 2 ? "rotate-6" : "-rotate-6"}`} />
                  <div>
                    <h2 id={`${category.id}-title`} className="text-xl font-bold">
                      {category.title}
                    </h2>
                    <p className="text-[0.9375rem] text-muted-ink">{category.blurb}</p>
                  </div>
                </div>
                <ul className="mt-3 divide-y divide-line border-y border-line">
                  {items.map((article) => (
                    <li key={article.slug}>
                      <ArticleLink article={article} />
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
