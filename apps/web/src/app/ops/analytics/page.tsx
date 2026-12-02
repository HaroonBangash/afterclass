import type { Metadata } from "next";
import { admin, automation } from "@afterclass/server";
import { BarList, FilterLinks, Panel, RateStat, hrefWith, type SearchParams } from "@/components/ops/ui";
import { Notice, PageHeader, Stat, TabLinks } from "@/components/ui/primitives";
import { date, money, param, pluralise } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const metadata: Metadata = { title: "Analytics" };

const WINDOWS = [7, 30, 90];

const DEFINITIONS: Array<[string, string]> = [
  ["Qualified request", "A request approved at review and opened to specialists. Spam and rejected requests are excluded."],
  ["24-hour match rate", "Approved requests that received at least one approved proposal within 24 hours ÷ approved requests whose full 24-hour window has passed."],
  ["Conversion", "Paid bookings ÷ approved requests in the period."],
  ["Completion rate", "Completed bookings ÷ paid bookings that have finished (completed or cancelled)."],
  ["Dispute rate", "Paid bookings with a dispute or refund case ÷ paid bookings."],
  ["30-day repeat", "First-time buyers who paid for a second booking within 30 days ÷ first-time buyers whose 30-day window has fully passed."],
  ["GMV", "Session value of paid bookings. Buyer fees are not part of GMV."],
  ["Platform fees", "Buyer fees plus talent commission, net of the fee share of refunds, from the ledger. Before processing costs and tax."],
  ["North Star", "Unique adult learners who, in the last 7 days, completed a verified session or had a question answered by someone else in the community."],
];

export default async function AnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("analytics.view");
  const query = await searchParams;
  const tab = param(query.tab) === "growth" ? "growth" : "marketplace";
  const days = WINDOWS.includes(Number(param(query.days))) ? Number(param(query.days)) : 30;
  const current = { tab: tab === "marketplace" ? undefined : tab, days: days === 30 ? undefined : String(days) };

  const header = (
    <>
      <PageHeader title="Analytics" lede="Measured from booking, ledger and community records. A rate is only shown once enough time has passed to measure it honestly." />
      <TabLinks
        label="Analytics sections"
        current={tab}
        tabs={[
          { key: "marketplace", label: "Marketplace", href: hrefWith("/ops/analytics", { days: current.days }, {}) },
          { key: "growth", label: "Growth and community", href: hrefWith("/ops/analytics", { days: current.days }, { tab: "growth" }) },
        ]}
      />
      <div className="mb-6">
        <FilterLinks label="Period" current={String(days)} options={WINDOWS.map((w) => ({ value: String(w), label: `Last ${w} days`, href: hrefWith("/ops/analytics", current, { days: w === 30 ? undefined : w }) }))} />
      </div>
    </>
  );

  if (tab === "growth") {
    const growth = await admin.getGrowthAnalytics(actor, days);
    const top = growth.funnel[0]?.count ?? 0;
    return (
      <>
        {header}
        <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Stat label="New members" value={growth.signups} />
          <Stat label="Verified their email" value={growth.verifiedSignups} hint={growth.signups > 0 ? `${Math.round((growth.verifiedSignups / growth.signups) * 100)}% of sign-ups` : undefined} />
          <Stat label="Community posts" value={growth.community.posts} hint={`${growth.community.replies} replies`} tone="peach" />
          <Stat label="Questions answered" value={`${growth.community.questionsAnswered} of ${growth.community.questions}`} hint="By someone other than the asker" tone="peach" />
        </div>
        <div className="grid gap-5 xl:grid-cols-2">
          <Panel title="Sign-up to booking funnel">
            <BarList
              title={`Members who joined in the last ${days} days`}
              rows={growth.funnel.map((step) => ({ label: step.step, value: step.count, note: top > 0 && step.count !== top ? `${Math.round((step.count / top) * 100)}%` : undefined }))}
            />
            <p className="mt-3 text-sm text-muted-ink">Each step counts members from this cohort who reached it. Recent sign-ups have had less time to progress.</p>
          </Panel>
          <Panel title="Where new members came from">
            <BarList title="Sign-ups by source" rows={growth.sources.map((s) => ({ label: s.source, value: s.signups, note: `${s.first_requests} requested · ${s.first_bookings} booked` }))} tone="bg-peach" />
            <p className="mt-3 text-sm text-muted-ink">
              A source is recorded only for people who agreed to analytics at sign-up. Everyone else is counted as &ldquo;Not shared&rdquo;.
            </p>
          </Panel>
          <Panel title="Weekly sign-ups">
            <BarList title="New member accounts per week" rows={growth.weeklySignups.map((w) => ({ label: `Week of ${date(w.week)}`, value: w.signups }))} />
          </Panel>
          <Panel title="Community and consent">
            <div className="grid gap-3 sm:grid-cols-2">
              <Stat label="People who posted or replied" value={growth.community.activePosters} />
              <Stat label="Active members" value={growth.consent.members} />
              <Stat label="Opted in to analytics" value={growth.consent.analyticsOptIn} hint={growth.consent.members > 0 ? `${Math.round((growth.consent.analyticsOptIn / growth.consent.members) * 100)}% of members` : undefined} />
              <Stat label="Opted in to marketing" value={growth.consent.marketingOptIn} hint={growth.consent.members > 0 ? `${Math.round((growth.consent.marketingOptIn / growth.consent.members) * 100)}% of members` : undefined} />
            </div>
            <p className="mt-3 text-sm text-muted-ink">Marketing messages may only go to members who opted in. Community figures count visible posts only.</p>
          </Panel>
        </div>
      </>
    );
  }

  const [figures, digest] = await Promise.all([admin.getMarketplaceAnalytics(actor, days), automation.operationsDigest(actor)]);
  return (
    <>
      {header}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Approved requests" value={figures.qualifiedRequests} />
        <Stat label="Paid bookings" value={figures.paidBookings} />
        <Stat label="GMV" value={money(figures.gmvMinor)} hint="Session value, excluding buyer fees" tone="lime" />
        <Stat label="Platform fees" value={money(figures.platformFeesMinor)} hint={`${money(figures.refundsMinor)} refunded in the period`} tone="lime" />
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <RateStat label="24-hour match rate" value={figures.matchRate24h} target="≥ 70%" definition={`${figures.matchedWithin24h} matched in time`} />
        <RateStat label="Conversion" value={figures.conversionRate} target="≥ 25%" definition="Paid bookings ÷ approved requests" />
        <RateStat label="Completion rate" value={figures.completionRate} target="≥ 90%" definition={`${figures.completedBookings} completed`} />
        <RateStat label="Dispute or refund rate" value={figures.disputeRate} target="< 5%" definition="Share of paid bookings with a case" />
        <RateStat label="30-day repeat" value={figures.repeatRate30d} target="≥ 30%" definition={`${figures.repeatBuyers30d} of ${figures.firstTimeBuyers} first-time buyers`} />
      </div>
      <Notice tone="info" className="mb-6" title="Small numbers">
        Targets are the pilot scorecard&rsquo;s proposals. With few bookings these rates move a lot from one booking to the next; read them alongside the counts.
      </Notice>

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel title="By channel">
          <BarList title="GMV by buyer channel" rows={figures.byChannel.map((c) => ({ label: c.channel, value: c.gmv_minor, note: pluralise(c.bookings, "booking") }))} format={(v) => money(v)} tone="bg-grape" />
        </Panel>
        <Panel title="By subject">
          <BarList title="Approved requests by subject" rows={figures.bySubject.map((s) => ({ label: s.subject, value: s.requests, note: `${s.bookings} booked · ${money(s.gmv_minor)}` }))} />
        </Panel>
        <Panel title="Weekly trend" className="xl:col-span-2">
          <div className="grid gap-6 lg:grid-cols-2">
            <BarList title="Paid bookings per week" rows={figures.weekly.map((w) => ({ label: `Week of ${date(w.week)}`, value: w.bookings, note: pluralise(w.requests, "request") }))} />
            <BarList title="GMV per week" rows={figures.weekly.map((w) => ({ label: `Week of ${date(w.week)}`, value: w.gmv_minor }))} format={(v) => money(v)} tone="bg-peach" />
          </div>
          <details className="mt-5">
            <summary className="link cursor-pointer">Show the weekly figures as a table</summary>
            <div className="mt-3 overflow-x-auto" role="region" aria-label="Weekly figures" tabIndex={0}>
              <table className="w-full min-w-[28rem] border-collapse text-left text-[0.9375rem]">
                <caption className="sr-only">Weekly requests, bookings and GMV</caption>
                <thead>
                  <tr className="border-b border-line">
                    <th scope="col" className="py-2 pr-4 text-sm text-muted-ink">
                      Week starting
                    </th>
                    <th scope="col" className="px-4 py-2 text-right text-sm text-muted-ink">
                      Approved requests
                    </th>
                    <th scope="col" className="px-4 py-2 text-right text-sm text-muted-ink">
                      Paid bookings
                    </th>
                    <th scope="col" className="py-2 pl-4 text-right text-sm text-muted-ink">
                      GMV
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {figures.weekly.map((w) => (
                    <tr key={w.week}>
                      <th scope="row" className="py-2 pr-4 font-normal">
                        {date(w.week)}
                      </th>
                      <td className="px-4 py-2 text-right tabular-nums">{w.requests}</td>
                      <td className="px-4 py-2 text-right tabular-nums">{w.bookings}</td>
                      <td className="py-2 pl-4 text-right tabular-nums">{money(w.gmv_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Panel>
        <Panel title="Supply">
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Verified specialists" value={figures.supply.verifiedTalent} />
            <Stat label="With availability" value={figures.supply.withAvailability} />
            <Stat label="Partners buying" value={figures.supply.activePartners} hint="In this period" />
          </div>
          <div className="mt-3">
            <Stat label="North Star (last 7 days)" value={figures.northStar} hint="Learners who received a verified session or meaningful peer support" tone="lime" />
          </div>
        </Panel>
        <Panel title="This week in plain words">
          <ul className="list-disc space-y-1.5 pl-5">
            {digest.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-muted-ink">A rule-based summary of the weekly scorecard (last 7 days). It is assembled from counts, not written by an AI model, and makes no decisions.</p>
        </Panel>
      </div>

      <Panel title="How each figure is defined" className="mt-5">
        <dl className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          {DEFINITIONS.map(([term, definition]) => (
            <div key={term}>
              <dt className="font-bold">{term}</dt>
              <dd className="text-[0.9375rem] text-muted-ink">{definition}</dd>
            </div>
          ))}
        </dl>
      </Panel>
    </>
  );
}
