import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { AppError, WEEKDAYS, formatMoney, minutesToClock } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { Rosette } from "@/components/brand/brand";
import { ListingCard, RatingLine } from "@/components/marketing/cards";
import { JsonLd, Wrap } from "@/components/marketing/parts";
import { Avatar, ButtonLink, PageSkeleton } from "@/components/ui/primitives";
import { date, isUuid } from "@/lib/format";

type Params = PageProps<"/experts/[id]">["params"];

async function load(id: string): Promise<talent.PublicTalentProfile | null> {
  if (!isUuid(id)) return null;
  try {
    return await talent.getPublicTalent(id);
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") return null;
    throw error;
  }
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const profile = await load(id).catch(() => null);
  if (!profile) return { title: "Expert not found", robots: { index: false } };
  return {
    title: `${profile.display_name} — verified expert`,
    description: profile.headline,
    alternates: { canonical: `/experts/${profile.account_id}` },
    openGraph: { title: `${profile.display_name} on AfterClass`, description: profile.headline, type: "profile" },
  };
}

export default function ExpertPage(props: PageProps<"/experts/[id]">) {
  return (
    <Wrap className="py-10 sm:py-14">
      <Suspense fallback={<PageSkeleton rows={5} />}>
        <Profile params={props.params} />
      </Suspense>
    </Wrap>
  );
}

const PORTFOLIO_LABEL: Record<string, string> = { qualification: "Qualifications", experience: "Experience", portfolio: "Portfolio" };

async function Profile({ params }: { params: Params }) {
  const { id } = await params;
  await connection();
  const profile = await load(id);
  if (!profile) notFound();

  const firstName = profile.display_name.split(" ")[0] ?? profile.display_name;
  const byDay = WEEKDAYS.map((day, index) => ({ day, slots: profile.availability.filter((slot) => slot.weekday === index) })).filter((entry) => entry.slots.length > 0);
  const portfolioGroups = ["qualification", "experience", "portfolio"].map((kind) => ({ kind, items: profile.portfolio.filter((item) => item.kind === kind) })).filter((group) => group.items.length > 0);

  return (
    <>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "Person",
          name: profile.display_name,
          description: profile.headline,
          knowsAbout: profile.skills,
          knowsLanguage: profile.languages,
          ...(profile.rating_count > 0 && profile.rating_avg !== null
            ? { aggregateRating: { "@type": "AggregateRating", ratingValue: profile.rating_avg, reviewCount: profile.rating_count, bestRating: 5 } }
            : {}),
        }}
      />
      <Link href="/explore" className="link mb-6 inline-flex items-center gap-1 text-sm no-underline hover:underline">
        <span aria-hidden>←</span> All experts
      </Link>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
        <div className="min-w-0">
          <header className="flex flex-wrap items-start gap-5">
            <Avatar name={profile.display_name} hue={profile.avatar_hue} size="lg" />
            <div className="min-w-0 flex-1">
              <h1 className="text-[2rem] font-bold leading-tight sm:text-[2.5rem]">{profile.display_name}</h1>
              <p className="mt-2 text-lg text-muted-ink">{profile.headline}</p>
              <div className="mt-3">
                <RatingLine average={profile.rating_avg} count={profile.rating_count} completed={profile.completed_bookings} />
              </div>
            </div>
          </header>

          <section aria-labelledby="verified" className="mt-8 flex gap-4 rounded-xl border-[1.5px] border-ink bg-lime-soft p-5">
            <Rosette className="h-12 w-12 shrink-0" />
            <div>
              <h2 id="verified" className="font-display text-lg font-bold">
                Verified by AfterClass{profile.verified_at ? ` on ${date(profile.verified_at)}` : ""}
              </h2>
              <p className="mt-1 text-[0.9375rem]">
                A member of our verification team reviewed {firstName}&rsquo;s identity and qualification evidence before this profile was listed. Only skills that the evidence supports are shown below.
                Verification is not a promise about results: no one on AfterClass can guarantee a grade.
              </p>
            </div>
          </section>

          <section aria-labelledby="skills" className="mt-9">
            <h2 id="skills" className="text-xl font-bold">
              Verified skills
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {profile.skills.map((skill) => (
                <li key={skill} className="rounded-md border border-ink bg-white px-3 py-1.5 text-sm font-bold">
                  {skill}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="about" className="mt-9">
            <h2 id="about" className="text-xl font-bold">
              How {firstName} teaches
            </h2>
            <p className="mt-3 max-w-reading whitespace-pre-line text-[1.0625rem] leading-relaxed">{profile.bio}</p>
          </section>

          <section aria-labelledby="background" className="mt-9">
            <h2 id="background" className="text-xl font-bold">
              Background
            </h2>
            <dl className="mt-3 divide-y divide-line border-y border-line">
              <div className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                <dt className="text-sm font-semibold text-muted-ink">Qualifications</dt>
                <dd className="whitespace-pre-line">{profile.qualifications}</dd>
              </div>
              <div className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                <dt className="text-sm font-semibold text-muted-ink">Teaching experience</dt>
                <dd className="whitespace-pre-line">{profile.teaching_experience}</dd>
              </div>
              <div className="grid gap-1 py-3.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-4">
                <dt className="text-sm font-semibold text-muted-ink">Languages</dt>
                <dd>{profile.languages.join(", ")}</dd>
              </div>
            </dl>
            {portfolioGroups.map((group) => (
              <div key={group.kind} className="mt-6">
                <h3 className="font-bold">{PORTFOLIO_LABEL[group.kind]}</h3>
                <ul className="mt-2 space-y-2.5">
                  {group.items.map((item) => (
                    <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-lg border border-line bg-white px-4 py-3">
                      <span>
                        <span className="font-semibold">{item.title}</span>
                        {item.organisation ? <span className="text-muted-ink"> · {item.organisation}</span> : null}
                        {item.verified ? <span className="ml-2 rounded-full bg-lime-soft px-2 py-0.5 text-xs font-bold text-success-ink">Evidence checked</span> : null}
                        {item.description ? <span className="mt-1 block text-[0.9375rem] text-muted-ink">{item.description}</span> : null}
                      </span>
                      {item.start_year || item.end_year ? (
                        <span className="text-sm text-muted-ink">
                          {item.start_year && item.end_year && item.start_year !== item.end_year ? `${item.start_year}–${item.end_year}` : item.start_year && !item.end_year ? `${item.start_year}–present` : (item.end_year ?? item.start_year)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>

          <section aria-labelledby="reviews" className="mt-9">
            <h2 id="reviews" className="text-xl font-bold">
              Reviews
            </h2>
            {profile.reviews.length === 0 ? (
              <p className="mt-3 rounded-lg border border-dashed border-line-strong bg-white p-5 text-muted-ink">
                {firstName} is new on AfterClass and has no reviews yet. Reviews can only be written by someone who completed a paid session, so this space stays empty until that happens.
              </p>
            ) : (
              <>
                <p className="mt-2 text-sm text-muted-ink">Written by people who completed a paid session with {firstName}. Reviewers are shown by first name only.</p>
                <ul className="mt-4 space-y-3">
                  {profile.reviews.map((review) => (
                    <li key={review.id} className="rounded-lg border border-line bg-white p-5">
                      <p className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold">
                          <span aria-hidden>{"★".repeat(review.rating)}</span>
                          <span aria-hidden className="text-line-strong">
                            {"★".repeat(5 - review.rating)}
                          </span>
                          <span className="sr-only">{review.rating} out of 5</span>
                        </span>
                        <span className="text-sm text-muted-ink">
                          {review.author} · {date(review.created_at)}
                        </span>
                      </p>
                      {review.body ? <p className="mt-2">{review.body}</p> : null}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>

          {profile.listings.length > 0 ? (
            <section aria-labelledby="services" className="mt-9">
              <h2 id="services" className="text-xl font-bold">
                Services {firstName} offers
              </h2>
              <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                {profile.listings.map((listing) => (
                  <li key={listing.id}>
                    <ListingCard listing={listing} showExpert={false} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside aria-label={`Book ${firstName}`} className="lg:sticky lg:top-24 lg:self-start">
          <div className="rounded-xl border-[1.5px] border-ink bg-white p-6 shadow-sticker">
            <p className="font-display text-[2rem] font-bold leading-none">{formatMoney(profile.hourly_rate_minor)}</p>
            <p className="mt-1 text-sm text-muted-ink">usual hourly rate, before the 5% service fee. The exact price is set in {firstName}&rsquo;s proposal.</p>
            <ButtonLink href={`/app/student/requests/new?expert=${profile.account_id}`} className="mt-5 w-full">
              Request a session with {firstName}
            </ButtonLink>
            <p className="mt-3 text-sm text-muted-ink">
              You describe what you want to learn, our team checks the request, then {firstName} replies with a proposal. Nothing is charged until you accept and pay.
            </p>
            <p className="mt-4 border-t border-line pt-4 text-sm">
              <strong>Booking for an organisation?</strong> Partner teams request {firstName} from their{" "}
              <Link href="/app" className="link">
                partner workspace
              </Link>
              , so the booking and invoice sit with the organisation.{" "}
              <Link href="/partners" className="link">
                About AfterClass Partners
              </Link>
            </p>
          </div>

          <div className="mt-5 rounded-xl border border-line bg-white p-6">
            <h2 className="font-display text-lg font-bold">Usual availability</h2>
            {byDay.length === 0 ? (
              <p className="mt-2 text-muted-ink">{firstName} has not published regular hours. Suggest times in your request.</p>
            ) : (
              <>
                <dl className="mt-3 space-y-2 text-[0.9375rem]">
                  {byDay.map((entry) => (
                    <div key={entry.day} className="flex justify-between gap-4">
                      <dt className="font-semibold">{entry.day}</dt>
                      <dd className="text-right text-muted-ink">{entry.slots.map((slot) => `${minutesToClock(slot.start_minute)}–${minutesToClock(slot.end_minute)}`).join(", ")}</dd>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-sm text-muted-ink">Times are in {profile.timezone.replace(/_/g, " ")}. Session times are agreed by both of you after booking.</p>
              </>
            )}
          </div>
        </aside>
      </div>
    </>
  );
}
