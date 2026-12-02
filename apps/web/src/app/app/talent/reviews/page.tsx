import type { Metadata } from "next";
import { bookings, talent } from "@afterclass/server";
import { Card, EmptyState, Notice, PageHeader, SectionHeading, Stat } from "@/components/ui/primitives";
import { BarList } from "@/features/talent/bar-list";
import { TalentStatusBanner, ensureTalentProfile } from "@/features/talent/gate";
import { date, money, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Reviews & performance" };

function monthLabel(month: string): string {
  const [year, value] = month.split("-").map(Number) as [number, number];
  return new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, value - 1, 1)));
}

const percent = (value: number | null) => (value === null ? "Not enough data yet" : `${value}%`);

export default async function TalentReviewsPage() {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  const [performance, reviews] = await Promise.all([talent.getTalentPerformance(actor), bookings.listReviewsAboutMe(actor, "buyer_to_talent")]);

  return (
    <>
      <PageHeader title="Reviews & performance" lede="How reliably your sessions go and what buyers say about them." />
      <TalentStatusBanner status={status} className="mb-6" />

      <Notice tone="info" className="mb-6">
        Performance here is about reliability and satisfaction. AfterClass never measures, ranks or rewards specialists on learners&rsquo; grades, and never on volume of work.
      </Notice>

      <section aria-label="Performance summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat
          label="Average rating"
          value={performance.ratingAvg === null ? "—" : `★ ${performance.ratingAvg}`}
          hint={performance.ratingCount > 0 ? `From ${pluralise(performance.ratingCount, "review")}` : "No reviews yet"}
          tone="lime"
        />
        <Stat label="Proposals chosen" value={percent(performance.winRate)} hint={`${performance.proposalsSelected} of ${pluralise(performance.proposalsSent, "proposal")} sent`} tone="lavender" />
        <Stat
          label="Bookings completed"
          value={percent(performance.completionRate)}
          hint={`${performance.bookingsCompleted} completed · ${performance.bookingsCancelled} cancelled after payment`}
          tone="blue"
        />
        <Stat label="Disputes upheld" value={performance.disputesUpheld} hint="Problems where our team refunded the buyer" tone="peach" />
      </section>

      <div className="mt-10 grid gap-8 lg:grid-cols-2">
        <section aria-labelledby="ratings">
          <SectionHeading id="ratings">Ratings</SectionHeading>
          <Card>
            {performance.ratingCount === 0 ? (
              <p className="text-muted-ink">Ratings appear after a buyer confirms a completed session and leaves a review. Only people you have actually taught can review you.</p>
            ) : (
              <BarList
                caption="Number of reviews at each rating"
                tone="lime"
                items={performance.ratingBreakdown.map((row) => ({ label: `${row.rating} star${row.rating === 1 ? "" : "s"}`, value: row.count, display: pluralise(row.count, "review") }))}
              />
            )}
          </Card>
        </section>
        <section aria-labelledby="monthly">
          <SectionHeading id="monthly">Paid out by month</SectionHeading>
          <Card>
            {performance.earningsByMonth.length === 0 ? (
              <p className="text-muted-ink">Monthly totals appear once a payout has been made.</p>
            ) : (
              <BarList
                caption="Net earnings paid out each month"
                items={performance.earningsByMonth.map((row) => ({ label: monthLabel(row.month), value: row.net_minor, display: money(row.net_minor), hint: pluralise(row.bookings, "booking") }))}
              />
            )}
          </Card>
        </section>
      </div>

      <section aria-labelledby="reviews" className="mt-10">
        <SectionHeading id="reviews">What buyers said</SectionHeading>
        {reviews.length === 0 ? (
          <EmptyState title="No reviews yet" mark="★">
            Reviews come only from buyers of completed, paid bookings. They are shown on your public profile with the reviewer&rsquo;s first name.
          </EmptyState>
        ) : (
          <ul className="space-y-3">
            {reviews.map((review) => (
              <li key={review.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="font-display text-lg font-bold">
                    <span aria-hidden>{"★".repeat(review.rating)}</span>
                    <span aria-hidden className="text-line-strong">
                      {"★".repeat(5 - review.rating)}
                    </span>
                    <span className="sr-only">{review.rating} out of 5</span>
                  </p>
                  <p className="text-sm text-muted-ink">
                    {review.author_label} · {date(review.created_at)}
                  </p>
                </div>
                {review.body ? <p className="mt-2 whitespace-pre-line">{review.body}</p> : <p className="mt-2 text-muted-ink">No written comment.</p>}
                <p className="mt-2 text-sm text-muted-ink">For: {review.booking_title}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
