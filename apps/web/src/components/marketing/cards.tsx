import Link from "next/link";
import { formatMoney } from "@afterclass/core";
import type { talent } from "@afterclass/server";
import { Rosette } from "@/components/brand/brand";
import { Avatar } from "@/components/ui/primitives";
import { pluralise } from "@/lib/format";

type TalentCard = talent.TalentCard;
type ListingView = talent.ListingView;

/** Rating is shown only when real reviews exist; otherwise the expert is plainly marked as new. */
export function RatingLine({ average, count, completed }: { average: number | null; count: number; completed: number }) {
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
      {count > 0 && average !== null ? (
        <span className="font-bold">
          <span aria-hidden>★ </span>
          {average.toFixed(1)} <span className="font-normal text-muted-ink">from {pluralise(count, "review")}</span>
        </span>
      ) : (
        <span className="rounded-full border border-ink bg-lime-soft px-2.5 py-0.5 text-xs font-bold">New on AfterClass</span>
      )}
      {completed > 0 ? <span className="text-muted-ink">{pluralise(completed, "session")} completed</span> : null}
    </p>
  );
}

export function ExpertCard({ expert }: { expert: TalentCard }) {
  const shown = expert.skills.slice(0, 4);
  const more = expert.skills.length - shown.length;
  return (
    <article className="card relative flex h-full flex-col p-5 transition-transform hover:-translate-y-0.5 has-[a:focus-visible]:outline has-[a:focus-visible]:outline-[3px] has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-grape-deep">
      <div className="flex items-start gap-3.5">
        <Avatar name={expert.display_name} hue={expert.avatar_hue} />
        <div className="min-w-0">
          <h3 className="text-lg font-bold leading-snug">
            {/* The whole card is the link target; the heading carries the accessible name. */}
            <Link href={`/experts/${expert.account_id}`} className="no-underline outline-none after:absolute after:inset-0 after:rounded-lg">
              {expert.display_name}
            </Link>
          </h3>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm font-semibold text-success-ink">
            <Rosette className="h-4 w-4" />
            Verified expert
          </p>
        </div>
      </div>
      <p className="mt-3.5">{expert.headline}</p>
      <ul aria-label="Verified skills" className="mt-3.5 flex flex-wrap gap-1.5">
        {shown.map((skill) => (
          <li key={skill} className="rounded-md bg-grape-wash px-2 py-1 text-xs font-bold text-grape-deep">
            {skill}
          </li>
        ))}
        {more > 0 ? <li className="px-1 py-1 text-xs font-semibold text-muted-ink">+{more} more</li> : null}
      </ul>
      <div className="mt-auto pt-4">
        <RatingLine average={expert.rating_avg} count={expert.rating_count} completed={expert.completed_bookings} />
        <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span>
            <span className="font-display text-xl font-bold">{formatMoney(expert.hourly_rate_minor)}</span>
            <span className="text-sm text-muted-ink"> / hour, before fees</span>
          </span>
          <span aria-hidden className="text-sm font-bold text-grape-deep">
            View profile →
          </span>
        </p>
      </div>
    </article>
  );
}

export const FORMAT_LABEL: Record<string, string> = { one_to_one: "One to one", small_group: "Small group" };

export function ListingCard({ listing, showExpert = true }: { listing: ListingView; showExpert?: boolean }) {
  return (
    <article className="card relative flex h-full flex-col p-5 transition-transform hover:-translate-y-0.5 has-[a:focus-visible]:outline has-[a:focus-visible]:outline-[3px] has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-grape-deep">
      <p className="eyebrow text-grape-deep">{listing.subject}</p>
      <h3 className="mt-2 text-lg font-bold leading-snug">
        <Link href={`/services/${listing.id}`} className="no-underline outline-none after:absolute after:inset-0 after:rounded-lg">
          {listing.title}
        </Link>
      </h3>
      <p className="mt-2 line-clamp-3 text-muted-ink">{listing.description}</p>
      <div className="mt-auto pt-4">
        <p className="text-sm text-muted-ink">
          {FORMAT_LABEL[listing.format] ?? listing.format} · {listing.session_minutes} minutes
          {showExpert ? <> · with {listing.talent_name}</> : null}
        </p>
        <p className="mt-3 flex items-baseline justify-between gap-3 border-t border-line pt-3">
          <span>
            <span className="font-display text-xl font-bold">{formatMoney(listing.price_minor)}</span>
            <span className="text-sm text-muted-ink"> per session, before fees</span>
          </span>
          <span aria-hidden className="text-sm font-bold text-grape-deep">
            Details →
          </span>
        </p>
      </div>
    </article>
  );
}
