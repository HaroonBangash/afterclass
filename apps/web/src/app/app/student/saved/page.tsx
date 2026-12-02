import type { Metadata } from "next";
import { talent } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader } from "@/components/ui/primitives";
import { toggleSavedTalentAction } from "@/features/actions";
import { TalentCard } from "@/features/talent-card";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Saved experts" };

export default async function SavedExpertsPage() {
  const actor = await requireMember();
  const cards = await talent.listTalentCardsByIds(await talent.listSavedTalentIds(actor));
  return (
    <>
      <PageHeader title="Saved experts" lede="Specialists you have bookmarked, so you can find them again or ask them directly." />
      {cards.length === 0 ? (
        <EmptyState title="No saved experts yet" mark="♡" action={<ButtonLink href="/app/student/experts">Browse experts</ButtonLink>}>
          Tap “Save” on any expert to keep them here.
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {cards.map((card) => (
            <li key={card.account_id}>
              <TalentCard
                card={card}
                actions={
                  <div className="flex items-center gap-2">
                    <form action={toggleSavedTalentAction}>
                      <input type="hidden" name="talentId" value={card.account_id} />
                      <input type="hidden" name="saved" value="true" />
                      <button type="submit" className="btn btn-quiet btn-sm">
                        Remove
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
    </>
  );
}
