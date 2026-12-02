import Link from "next/link";
import type { ReactNode } from "react";
import type { talent } from "@afterclass/server";
import { Avatar, StatusPill } from "@/components/ui/primitives";
import { money, pluralise } from "@/lib/format";

/** A specialist as shown in discovery. Ratings appear only when genuine reviews exist. */
export function TalentCard({ card, actions }: { card: talent.TalentCard; actions?: ReactNode }) {
  return (
    <article className="card flex h-full flex-col p-5">
      <div className="flex items-start gap-3">
        <Avatar name={card.display_name} hue={card.avatar_hue} />
        <div className="min-w-0 flex-1">
          <h3 className="text-lg font-bold">
            <Link href={`/experts/${card.account_id}`} className="underline-offset-4 hover:underline">
              {card.display_name}
            </Link>
          </h3>
          <p className="text-sm text-muted-ink">{card.headline}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <StatusPill tone="positive">Verified</StatusPill>
        {card.is_new ? <StatusPill tone="info">New on AfterClass</StatusPill> : null}
      </div>
      <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Verified skills">
        {card.skills.slice(0, 5).map((skill) => (
          <li key={skill} className="rounded-md bg-lavender px-2 py-0.5 text-sm font-semibold">
            {skill}
          </li>
        ))}
      </ul>
      <p className="mt-3 text-sm">
        {card.rating_count > 0 ? (
          <>
            <span aria-hidden>★</span> <strong>{card.rating_avg}</strong> from {pluralise(card.rating_count, "review")}
          </>
        ) : (
          <span className="text-muted-ink">No reviews yet</span>
        )}
        {card.completed_bookings > 0 ? ` · ${pluralise(card.completed_bookings, "session")} completed` : ""}
      </p>
      <div className="mt-auto flex flex-wrap items-center justify-between gap-3 pt-4">
        <p>
          <span className="font-display text-xl font-bold">{money(card.hourly_rate_minor)}</span>
          <span className="text-sm text-muted-ink"> / hour</span>
        </p>
        {actions}
      </div>
    </article>
  );
}
