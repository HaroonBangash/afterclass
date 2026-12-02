import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { LANGUAGES, SUBJECT_CATEGORIES, WEEKDAYS, parseMajorToMinor } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { Rosette, Sticker } from "@/components/brand/brand";
import { ExpertCard } from "@/components/marketing/cards";
import { CardGridSkeleton, PageIntro, Wrap } from "@/components/marketing/parts";
import { ButtonLink, EmptyState, Pagination } from "@/components/ui/primitives";
import { param, pluralise } from "@/lib/format";

export const metadata: Metadata = {
  title: "Find a verified expert",
  description:
    "Browse tutors, lecturers and practitioners whose qualifications AfterClass has checked. Filter by subject, language, price and availability, then request a session.",
  alternates: { canonical: "/explore" },
};

const PAGE_SIZE = 12;
const SORTS = [
  { value: "recommended", label: "Recommended" },
  { value: "rate_low", label: "Price: low to high" },
  { value: "rating", label: "Highest rated" },
  { value: "newest", label: "Newest experts" },
] as const;
type Sort = (typeof SORTS)[number]["value"];

export default function ExplorePage(props: PageProps<"/explore">) {
  return (
    <>
      <PageIntro
        eyebrow="AfterClass Marketplace"
        title={
          <>
            Experts who teach, <span className="squiggle">checked</span> by people
          </>
        }
        lede="Every expert here applied with evidence of their qualifications and was approved by a member of our team. Browse, then tell them what you want to learn."
        art={
          <div className="relative">
            <Rosette className="h-36 w-36" />
            <Sticker color="peach" tilt={8} className="absolute -bottom-3 -right-10">
              Verified on evidence
            </Sticker>
          </div>
        }
      />
      <Wrap as="section" className="pb-4">
        <Suspense fallback={<CardGridSkeleton />}>
          <Results searchParams={props.searchParams} />
        </Suspense>
      </Wrap>

      <Wrap as="section" className="pt-14">
        <div className="grid gap-8 rounded-xl border border-line bg-white p-6 sm:p-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div>
            <h2 className="text-2xl font-bold">How &ldquo;Recommended&rdquo; is ordered</h2>
            <p className="mt-3 text-muted-ink">No one can pay to appear higher. There are no sponsored profiles and no bidding fees.</p>
          </div>
          <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
            {[
              ["Verified skill", "A confirmed skill in the subject you searched for counts most."],
              ["Reviews", "From completed, paid sessions only, smoothed so one review cannot dominate."],
              ["Reliability", "Sessions completed without an upheld complaint."],
              ["Availability", "Published availability, and a match for the day you chose."],
              ["Conduct", "Upheld moderation decisions lower a ranking for a time."],
              ["A fair start", "New experts get a modest boost until they have three sessions behind them."],
            ].map(([term, detail]) => (
              <li key={term}>
                <p className="font-bold">{term}</p>
                <p className="text-[0.9375rem] text-muted-ink">{detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </Wrap>
    </>
  );
}

async function Results({ searchParams }: { searchParams: PageProps<"/explore">["searchParams"] }) {
  const query = await searchParams;
  await connection();

  const allSubjects = SUBJECT_CATEGORIES.flatMap((category) => category.subjects.map((subject) => subject.slug as string));
  const q = param(query.q)?.slice(0, 80);
  const subject = allSubjects.includes(param(query.subject) ?? "") ? param(query.subject) : undefined;
  const category = SUBJECT_CATEGORIES.some((c) => c.slug === param(query.category)) ? param(query.category) : undefined;
  const language = (LANGUAGES as readonly string[]).includes(param(query.language) ?? "") ? param(query.language) : undefined;
  const maxRateText = param(query.maxRate);
  const maxRateMinor = maxRateText ? (parseMajorToMinor(maxRateText) ?? undefined) : undefined;
  const weekdayText = param(query.weekday);
  const weekday = weekdayText !== undefined && /^[0-6]$/.test(weekdayText) ? Number(weekdayText) : undefined;
  const sort: Sort = SORTS.some((s) => s.value === param(query.sort)) ? (param(query.sort) as Sort) : "recommended";
  const page = Math.min(Math.max(Number.parseInt(param(query.page) ?? "1", 10) || 1, 1), 500);

  const { items, total } = await talent.searchTalent(
    { query: q, subjectSlug: subject, categorySlug: subject ? undefined : category, language, maxRateMinor: maxRateMinor && maxRateMinor > 0 ? maxRateMinor : undefined, weekday, sort },
    { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
  );

  const active: Record<string, string | undefined> = { q, subject, category: subject ? undefined : category, language, maxRate: maxRateMinor ? maxRateText : undefined, weekday: weekdayText && weekday !== undefined ? weekdayText : undefined, sort: sort === "recommended" ? undefined : sort };
  const filtered = Object.entries(active).some(([key, value]) => key !== "sort" && value);
  const hrefFor = (overrides: Record<string, string | undefined>) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...active, ...overrides })) if (value) params.set(key, value);
    const text = params.toString();
    return text ? `/explore?${text}` : "/explore";
  };

  return (
    <>
      <nav aria-label="Browse by subject area" className="mb-5 flex flex-wrap gap-2">
        <Link href={hrefFor({ category: undefined, subject: undefined, page: undefined })} aria-current={!category && !subject ? "true" : undefined} className={`btn btn-sm ${!category && !subject ? "btn-lime" : "btn-secondary"}`}>
          All subjects
        </Link>
        {SUBJECT_CATEGORIES.map((item) => (
          <Link
            key={item.slug}
            href={hrefFor({ category: item.slug, subject: undefined, page: undefined })}
            aria-current={category === item.slug && !subject ? "true" : undefined}
            className={`btn btn-sm ${category === item.slug && !subject ? "btn-lime" : "btn-secondary"}`}
          >
            {item.name}
          </Link>
        ))}
      </nav>

      <form method="get" action="/explore" role="search" aria-label="Filter experts" className="card grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-6">
        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="explore-q" className="field-label">
            Search
          </label>
          <input id="explore-q" name="q" type="search" defaultValue={q ?? ""} placeholder="A topic, skill or name" className="input" maxLength={80} />
        </div>
        <div>
          <label htmlFor="explore-subject" className="field-label">
            Subject
          </label>
          <select id="explore-subject" name="subject" defaultValue={subject ?? ""} className="input">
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
        <div>
          <label htmlFor="explore-language" className="field-label">
            Language
          </label>
          <select id="explore-language" name="language" defaultValue={language ?? ""} className="input">
            <option value="">Any language</option>
            {LANGUAGES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="explore-weekday" className="field-label">
            Available on
          </label>
          <select id="explore-weekday" name="weekday" defaultValue={weekday !== undefined ? String(weekday) : ""} className="input">
            <option value="">Any day</option>
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="explore-rate" className="field-label">
            Max hourly rate (£)
          </label>
          <input id="explore-rate" name="maxRate" type="number" inputMode="decimal" min={10} max={500} step={1} defaultValue={maxRateMinor ? maxRateText : ""} placeholder="Any" className="input" />
        </div>
        <div className="sm:col-span-2 lg:col-span-2">
          <label htmlFor="explore-sort" className="field-label">
            Sort by
          </label>
          <select id="explore-sort" name="sort" defaultValue={sort} className="input">
            {SORTS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        {category && !subject ? <input type="hidden" name="category" value={category} /> : null}
        <div className="flex flex-wrap items-end gap-2.5 sm:col-span-2 lg:col-span-4">
          <button type="submit" className="btn btn-primary">
            Show experts
          </button>
          {filtered ? (
            <Link href="/explore" className="btn btn-quiet">
              Clear filters
            </Link>
          ) : null}
        </div>
      </form>

      <p role="status" className="mb-4 mt-7 font-semibold">
        {total === 0 ? "No experts match those filters" : `${pluralise(total, "verified expert")}${filtered ? " match your filters" : ""}`}
      </p>

      {items.length === 0 ? (
        <EmptyState
          title={filtered ? "Nobody matches all of those filters yet" : "No experts are listed yet"}
          action={
            <div className="flex flex-wrap justify-center gap-3">
              {filtered ? (
                <ButtonLink href="/explore" variant="secondary">
                  Clear filters
                </ButtonLink>
              ) : null}
              <ButtonLink href="/register">Post a learning request</ButtonLink>
            </div>
          }
        >
          {filtered
            ? "Try a broader subject or remove a filter. You can also post a learning request and let verified experts in that subject come to you."
            : "We are verifying our first experts. Create a free account and post a learning request; we will let matching experts know as they are approved."}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((expert) => (
            <li key={expert.account_id}>
              <ExpertCard expert={expert} />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={page * PAGE_SIZE < total} hrefFor={(next) => hrefFor({ page: next > 1 ? String(next) : undefined })} />
    </>
  );
}
