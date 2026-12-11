import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { SUBJECT_CATEGORIES } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { Laptop } from "@/components/brand/brand";
import { ListingCard } from "@/components/marketing/cards";
import { CardGridSkeleton, PageIntro, Wrap } from "@/components/marketing/parts";
import { ButtonLink, EmptyState } from "@/components/ui/primitives";
import { param, pluralise } from "@/lib/format";

export const metadata: Metadata = {
  title: "Explore learning services",
  description:
    "Ready-made tutoring and coaching sessions from verified experts, each with clear outcomes, a set length and a price shown in full. Every listing is reviewed before it is published.",
  alternates: { canonical: "/services" },
};

export default function ServicesPage(props: PageProps<"/services">) {
  return (
    <>
      <PageIntro
        tone="blue"
        eyebrow="Service catalogue"
        title="Sessions with a clear outcome and a clear price"
        lede="Not sure how to describe what you need? Start from a session an expert has already designed. Each one says what you will be able to do afterwards, how long it takes and what it costs."
        art={<Laptop className="h-40 w-auto" />}
      />
      <Wrap as="section" className="py-10">
        <Suspense fallback={<CardGridSkeleton />}>
          <Catalogue searchParams={props.searchParams} />
        </Suspense>
      </Wrap>
      <Wrap as="section">
        <div className="grid gap-6 rounded-xl bg-band p-6 text-white sm:p-8 md:grid-cols-3">
          {[
            ["Reviewed before it goes live", "A moderator reads every listing and every later edit. Listings that promise grades or offer finished work are not published."],
            ["Still a request, never a blind purchase", "Choosing a service starts a learning request to that expert. Our team checks it, the expert confirms the plan, and only then do you pay."],
            ["Teaching, not doing", "A service is time with an expert who explains, demonstrates and gives feedback. The work you hand in stays yours."],
          ].map(([title, detail]) => (
            <div key={title}>
              <h2 className="font-display text-lg font-bold text-lime">{title}</h2>
              <p className="mt-2 text-white/85">{detail}</p>
            </div>
          ))}
        </div>
      </Wrap>
    </>
  );
}

async function Catalogue({ searchParams }: { searchParams: PageProps<"/services">["searchParams"] }) {
  const query = await searchParams;
  await connection();
  const subjects = SUBJECT_CATEGORIES.flatMap((category) => category.subjects.map((subject) => subject.slug as string));
  const q = param(query.q)?.slice(0, 80);
  const subject = subjects.includes(param(query.subject) ?? "") ? param(query.subject) : undefined;
  const category = SUBJECT_CATEGORIES.some((c) => c.slug === param(query.category)) ? param(query.category) : undefined;
  const listings = await talent.listListings({ publicOnly: true, query: q, subjectSlug: subject, categorySlug: subject ? undefined : category, page: { limit: 60 } });
  const filtered = Boolean(q || subject || category);

  return (
    <>
      <form method="get" action="/services" role="search" aria-label="Filter services" className="card grid gap-4 p-5 md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1.3fr)_auto]">
        <div>
          <label htmlFor="services-q" className="field-label">
            Search
          </label>
          <input id="services-q" name="q" type="search" defaultValue={q ?? ""} placeholder="For example SPSS, referencing, Python" className="input" maxLength={80} />
        </div>
        <div>
          <label htmlFor="services-category" className="field-label">
            Subject area
          </label>
          <select id="services-category" name="category" defaultValue={category ?? ""} className="input">
            <option value="">Any area</option>
            {SUBJECT_CATEGORIES.map((item) => (
              <option key={item.slug} value={item.slug}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="services-subject" className="field-label">
            Subject
          </label>
          <select id="services-subject" name="subject" defaultValue={subject ?? ""} className="input">
            <option value="">Any subject</option>
            {SUBJECT_CATEGORIES.map((item) => (
              <optgroup key={item.slug} label={item.name}>
                {item.subjects.map((s) => (
                  <option key={s.slug} value={s.slug}>
                    {s.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div className="flex items-end gap-2.5">
          <button type="submit" className="btn btn-primary">
            Show services
          </button>
          {filtered ? (
            <Link href="/services" className="btn btn-quiet">
              Clear
            </Link>
          ) : null}
        </div>
      </form>

      <p role="status" className="mb-4 mt-7 font-semibold">
        {listings.length === 0 ? "No services match" : `${pluralise(listings.length, "service")}${filtered ? " match your filters" : " available"}`}
      </p>

      {listings.length === 0 ? (
        <EmptyState
          title={filtered ? "Nothing in the catalogue for that yet" : "The catalogue is just getting started"}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <ButtonLink href="/explore" variant="secondary">
                Browse experts
              </ButtonLink>
              <ButtonLink href="/register">Post a learning request</ButtonLink>
            </div>
          }
        >
          You do not need a listing to get help. Describe what you want to learn in a request and verified experts in that subject will send you proposals.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {listings.map((listing) => (
            <li key={listing.id}>
              <ListingCard listing={listing} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
