import type { Metadata } from "next";
import type { StatusTone } from "@afterclass/core";
import { talent } from "@afterclass/server";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { DialogButton } from "@/components/ui/dialog";
import { ButtonLink, EmptyState, Notice, PageHeader, StatusPill } from "@/components/ui/primitives";
import { archiveListingAction } from "@/features/talent/actions";
import { AvailableOnceVerified, ensureTalentProfile } from "@/features/talent/gate";
import { date, money, param } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Services" };

const STATE: Record<string, { tone: StatusTone; label: string; next: string }> = {
  in_review: { tone: "info", label: "In review", next: "With our review team. Nothing for you to do; we will notify you." },
  published: { tone: "positive", label: "Published", next: "Learners can find it and send you a direct request." },
  rejected: { tone: "danger", label: "Not approved", next: "Read the reason, edit the listing and send it for review again." },
  archived: { tone: "neutral", label: "Archived", next: "Hidden from learners." },
  draft: { tone: "neutral", label: "Draft", next: "Edit and send it for review." },
};

export default async function TalentServicesPage({ searchParams }: PageProps<"/app/talent/services">) {
  const actor = await requireMember();
  const status = ensureTalentProfile(actor);
  if (status !== "approved") {
    return (
      <>
        <PageHeader title="Services" lede="Ready-made sessions learners can ask you for directly." />
        <AvailableOnceVerified status={status} feature="Service listings" />
      </>
    );
  }
  const saved = param((await searchParams).saved);
  const listings = await talent.listListings({ talentId: actor.accountId });
  const live = listings.filter((listing) => listing.state !== "archived");
  const archived = listings.filter((listing) => listing.state === "archived");

  return (
    <>
      <PageHeader
        title="Services"
        lede="Ready-made sessions learners can ask you for directly. Every listing, and every change to one, is reviewed before it is public."
        actions={live.length < 12 ? <ButtonLink href="/app/talent/services/new">New service</ButtonLink> : undefined}
      />
      {saved ? (
        <Notice tone="positive" title="Sent for review" className="mb-6">
          A person on our team will check the listing. It becomes visible to learners once approved.
        </Notice>
      ) : null}

      {live.length === 0 ? (
        <EmptyState title="No services yet" action={<ButtonLink href="/app/talent/services/new">Create your first service</ButtonLink>}>
          Describe a session you teach often, such as an introduction to a tool or a clinic on one topic. Learners who choose it send you a direct request.
        </EmptyState>
      ) : (
        <ul className="space-y-3">
          {live.map((listing) => {
            const state = STATE[listing.state] ?? STATE.draft!;
            return (
              <li key={listing.id} className="card p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-lg font-bold">{listing.title}</h2>
                    <p className="mt-0.5 text-sm text-muted-ink">
                      {listing.subject} · {listing.format === "small_group" ? "Small group" : "One to one"} · {listing.session_minutes} minutes · updated {date(listing.updated_at)}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <StatusPill tone={state.tone}>{state.label}</StatusPill>
                    <span className="font-display font-bold">{money(listing.price_minor)}</span>
                  </div>
                </div>
                <p className="mt-2 text-sm text-muted-ink">{state.next}</p>
                {listing.state === "rejected" && listing.moderation_reason ? (
                  <Notice tone="danger" title="Why it was not approved" className="mt-3">
                    <p className="whitespace-pre-line">{listing.moderation_reason}</p>
                  </Notice>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2.5">
                  <ButtonLink href={`/app/talent/services/${listing.id}/edit`} variant="secondary" size="sm">
                    {listing.state === "published" ? "Edit (returns to review)" : "Edit"}
                  </ButtonLink>
                  {listing.state === "published" ? (
                    <ButtonLink href={`/services/${listing.id}`} variant="quiet" size="sm">
                      View public page
                    </ButtonLink>
                  ) : null}
                  <DialogButton label="Archive" title="Archive this service?" variant="quiet" size="sm">
                    <ActionForm action={archiveListingAction} className="space-y-4">
                      <input type="hidden" name="listingId" value={listing.id} />
                      <p className="text-muted-ink">It will be hidden from learners straight away. Archived listings cannot be edited or restored; you can always create a new one.</p>
                      <SubmitButton variant="danger" pendingLabel="Archiving…">
                        Archive service
                      </SubmitButton>
                    </ActionForm>
                  </DialogButton>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {archived.length > 0 ? (
        <details className="mt-8 rounded-lg border border-line bg-white p-4">
          <summary className="cursor-pointer font-bold">Archived ({archived.length})</summary>
          <ul className="mt-3 space-y-2 text-[0.9375rem] text-muted-ink">
            {archived.map((listing) => (
              <li key={listing.id}>
                {listing.title} · {listing.subject} · {money(listing.price_minor)}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </>
  );
}
