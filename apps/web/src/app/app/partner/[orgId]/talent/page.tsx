import type { Metadata } from "next";
import { SUBJECT_CATEGORIES } from "@afterclass/core";
import { organisations, talent } from "@afterclass/server";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { ButtonLink, EmptyState, Notice, PageHeader, Pagination, SectionHeading } from "@/components/ui/primitives";
import { addPreferredTalentAction, removePreferredTalentAction, savePreferredNoteAction } from "@/features/partner/actions";
import { can, getOrg, isApproved } from "@/features/partner/org";
import { TalentCard } from "@/features/talent-card";
import { param, pluralise } from "@/lib/format";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Talent network" };

const PAGE_SIZE = 9;

export default async function PartnerTalentPage({ params, searchParams }: PageProps<"/app/partner/[orgId]/talent">) {
  const actor = await requireMember();
  const org = await getOrg((await params).orgId);
  const base = `/app/partner/${org.id}`;
  const query = await searchParams;
  const page = Math.max(1, Number(param(query.page)) || 1);
  const subject = param(query.subject);
  const text = param(query.q);

  const preferred = await organisations.listPreferredTalentIds(actor, org.id);
  const [preferredCards, results] = await Promise.all([
    talent.listTalentCardsByIds(preferred.map((row) => row.talent_id)),
    talent.searchTalent({ subjectSlug: subject, query: text, sort: "recommended" }, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE }),
  ]);
  const notes = new Map(preferred.map((row) => [row.talent_id, row.note]));
  const preferredIds = new Set(preferredCards.map((card) => card.account_id));
  const canManage = can(org, "org.talent.manage") && isApproved(org);
  const canRequest = can(org, "org.requests.manage") && isApproved(org);
  const hrefFor = (target: number) => {
    const next = new URLSearchParams();
    if (subject) next.set("subject", subject);
    if (text) next.set("q", text);
    if (target > 1) next.set("page", String(target));
    const qs = next.toString();
    return `${base}/talent${qs ? `?${qs}` : ""}#find`;
  };

  return (
    <>
      <PageHeader
        title="Talent network"
        lede="Specialists your organisation likes to work with, and everyone else who has been verified by our team. All work is still arranged and paid for through AfterClass."
      />

      <section aria-labelledby="preferred" className="mb-12">
        <SectionHeading id="preferred">Your preferred specialists</SectionHeading>
        {preferredCards.length === 0 ? (
          <EmptyState title="No preferred specialists yet" mark="♡">
            {canManage
              ? "Add specialists from the list below so your team can find them again and request them directly."
              : "The owner or a coordinator can add specialists here once the organisation is verified."}
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {preferredCards.map((card) => (
              <li key={card.account_id} className="flex flex-col gap-2">
                <TalentCard
                  card={card}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      {canRequest ? (
                        <ButtonLink href={`${base}/requests/new?expert=${card.account_id}`} size="sm" variant="secondary">
                          Request
                        </ButtonLink>
                      ) : null}
                      {canManage ? (
                        <form action={removePreferredTalentAction}>
                          <input type="hidden" name="orgId" value={org.id} />
                          <input type="hidden" name="talentId" value={card.account_id} />
                          <button type="submit" className="btn btn-quiet btn-sm">
                            Remove<span className="sr-only"> {card.display_name} from preferred specialists</span>
                          </button>
                        </form>
                      ) : null}
                    </div>
                  }
                />
                {canManage ? (
                  <ActionForm action={savePreferredNoteAction} className="rounded-lg border border-line bg-white p-3">
                    <input type="hidden" name="orgId" value={org.id} />
                    <input type="hidden" name="talentId" value={card.account_id} />
                    <Field name="note" label={`Team note about ${card.display_name}`} maxLength={300} defaultValue={notes.get(card.account_id) ?? ""} hint="Only your team sees this. Do not include learner details." />
                    <div className="mt-2">
                      <SubmitButton size="sm" variant="secondary" pendingLabel="Saving…">
                        Save note
                      </SubmitButton>
                    </div>
                  </ActionForm>
                ) : notes.get(card.account_id) ? (
                  <p className="rounded-lg border border-line bg-white p-3 text-sm">
                    <span className="font-semibold">Team note:</span> {notes.get(card.account_id)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {preferred.length > preferredCards.length ? (
          <Notice tone="info" className="mt-4">
            {pluralise(preferred.length - preferredCards.length, "preferred specialist")} cannot be shown at the moment because they are no longer verified or available.
          </Notice>
        ) : null}
      </section>

      <section aria-labelledby="find">
        <SectionHeading id="find">Find verified specialists</SectionHeading>
        <form method="get" className="card mb-5 grid gap-4 p-4 sm:grid-cols-[2fr_2fr_auto]" role="search" aria-label="Filter specialists">
          <div>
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
          <div className="flex items-end gap-2">
            <button type="submit" className="btn btn-primary">
              Show specialists
            </button>
            <ButtonLink href={`${base}/talent`} variant="quiet">
              Clear
            </ButtonLink>
          </div>
        </form>

        <p className="mb-4 text-sm text-muted-ink" role="status">
          {pluralise(results.total, "verified specialist")} found. There are no paid placements.
        </p>

        {results.items.length === 0 ? (
          <EmptyState title="No specialists match that search" action={canRequest ? <ButtonLink href={`${base}/requests/new`}>Post a request</ButtonLink> : undefined}>
            Try a wider search, or post a learning request and let matching specialists send proposals.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {results.items.map((card) => (
              <li key={card.account_id}>
                <TalentCard
                  card={card}
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      {preferredIds.has(card.account_id) ? (
                        <span className="text-sm font-semibold text-muted-ink">♥ Preferred</span>
                      ) : canManage ? (
                        <form action={addPreferredTalentAction}>
                          <input type="hidden" name="orgId" value={org.id} />
                          <input type="hidden" name="talentId" value={card.account_id} />
                          <input type="hidden" name="note" value="" />
                          <button type="submit" className="btn btn-quiet btn-sm">
                            ♡ Add to preferred<span className="sr-only">: {card.display_name}</span>
                          </button>
                        </form>
                      ) : null}
                      {canRequest ? (
                        <ButtonLink href={`${base}/requests/new?expert=${card.account_id}`} size="sm" variant="secondary">
                          Request
                        </ButtonLink>
                      ) : null}
                    </div>
                  }
                />
              </li>
            ))}
          </ul>
        )}
        <Pagination page={page} hasMore={page * PAGE_SIZE < results.total} hrefFor={hrefFor} />
      </section>
    </>
  );
}
