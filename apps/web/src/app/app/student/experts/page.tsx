import type { Metadata } from "next";
import { LANGUAGES, SUBJECT_CATEGORIES, WEEKDAYS, parseMajorToMinor } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { toggleSavedTalentAction } from "@/features/actions";
import { TalentCard } from "@/features/talent-card";
import { param, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Find experts" };

const PAGE_SIZE = 12;

export default async function StudentExpertsPage({ searchParams }: PageProps<"/app/student/experts">) {
  const actor = await requireMember();
  const query = await searchParams;
  const page = Math.max(1, Number(param(query.page)) || 1);
  const subject = param(query.subject);
  const text = param(query.q);
  const language = param(query.language);
  const maxRate = param(query.maxRate);
  const weekday = param(query.weekday);
  const sort = param(query.sort);
  const [results, savedIds] = await Promise.all([
    talent.searchTalent(
      {
        subjectSlug: subject,
        query: text,
        language,
        maxRateMinor: maxRate ? (parseMajorToMinor(maxRate) ?? undefined) : undefined,
        weekday: weekday !== undefined && /^[0-6]$/.test(weekday) ? Number(weekday) : undefined,
        sort: sort === "rate_low" || sort === "rating" || sort === "newest" ? sort : "recommended",
      },
      { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
    ),
    talent.listSavedTalentIds(actor),
  ]);
  const saved = new Set(savedIds);
  const hrefFor = (target: number) => {
    const next = new URLSearchParams();
    for (const [key, value] of Object.entries({ subject, q: text, language, maxRate, weekday, sort })) if (value) next.set(key, value);
    if (target > 1) next.set("page", String(target));
    const qs = next.toString();
    return `/app/student/experts${qs ? `?${qs}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title="Find an expert"
        lede="Every specialist here has been verified by a person on our team. Ask one directly, or post a request and compare proposals."
        actions={<ButtonLink href="/app/student/requests/new">Post a request instead</ButtonLink>}
      />

      <form method="get" className="card mb-6 grid grid-cols-2 gap-x-3 gap-y-4 p-4 sm:gap-x-4 lg:grid-cols-4" role="search" aria-label="Filter experts">
        <div className="col-span-2">
          <label htmlFor="q" className="field-label">
            Search
          </label>
          <input id="q" name="q" type="search" defaultValue={text} placeholder="Name, topic or skill" className="input" />
        </div>
        <div>
          <label htmlFor="subject" className="field-label">
            Subject
          </label>
          <select id="subject" name="subject" defaultValue={subject ?? ""} className="input">
            <option value="">Any subject</option>
            {SUBJECT_CATEGORIES.map((category) => (
              <optgroup key={category.slug} label={category.name}>
                {category.subjects.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="weekday" className="field-label">
            Available on
          </label>
          <select id="weekday" name="weekday" defaultValue={weekday ?? ""} className="input">
            <option value="">Any day</option>
            {WEEKDAYS.map((day, index) => (
              <option key={day} value={index}>
                {day}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="language" className="field-label">
            Language
          </label>
          <select id="language" name="language" defaultValue={language ?? ""} className="input">
            <option value="">Any language</option>
            {LANGUAGES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="sort" className="field-label">
            Sort by
          </label>
          <select id="sort" name="sort" defaultValue={sort ?? "recommended"} className="input">
            <option value="recommended">Recommended</option>
            <option value="rate_low">Price, low to high</option>
            <option value="rating">Rating</option>
            <option value="newest">Newest</option>
          </select>
        </div>
        <div>
          <label htmlFor="maxRate" className="field-label">
            Max hourly rate (£)
          </label>
          <input id="maxRate" name="maxRate" inputMode="decimal" defaultValue={maxRate} placeholder="Any" className="input" />
        </div>
        <div className="col-span-2 flex items-end gap-2 lg:col-span-1">
          <button type="submit" className="btn btn-primary">
            Show experts
          </button>
          <ButtonLink href="/app/student/experts" variant="quiet">
            Clear filters
          </ButtonLink>
        </div>
      </form>

      <p className="mb-4 text-sm text-muted-ink" role="status">
        {pluralise(results.total, "verified expert")} found. Recommended order weighs verified skills, reviews, reliability and availability, and gives new experts fair exposure. There are no paid placements.
      </p>

      {results.items.length === 0 ? (
        <EmptyState title="No experts match those filters" action={<ButtonLink href="/app/student/requests/new">Post a request</ButtonLink>}>
          Try widening your search, or post a learning request and let matching specialists come to you.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {results.items.map((card) => (
            <li key={card.account_id}>
              <TalentCard
                card={card}
                actions={
                  <div className="flex items-center gap-2">
                    <form action={toggleSavedTalentAction}>
                      <input type="hidden" name="talentId" value={card.account_id} />
                      <input type="hidden" name="saved" value={String(saved.has(card.account_id))} />
                      <button type="submit" className="btn btn-quiet btn-sm" aria-pressed={saved.has(card.account_id)}>
                        {saved.has(card.account_id) ? "♥ Saved" : "♡ Save"}
                      </button>
                    </form>
                    <ButtonLink href={`/app/student/requests/new?expert=${card.account_id}`} size="sm" variant="secondary">
                      Request
                    </ButtonLink>
                  </div>
                }
              />
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={page * PAGE_SIZE < results.total} hrefFor={hrefFor} />
    </>
  );
}
