import type { Metadata } from "next";
import { community } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, SectionHeading } from "@/components/ui/primitives";
import { CommunityNav, GroupTile } from "@/features/community-views";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Communities and study groups" };

export default async function CommunityGroupsPage() {
  const actor = await requireMember();
  const [groups, studyGroups] = await Promise.all([community.listGroups(actor), community.listGroups(actor, { kind: "study_group" })]);
  return (
    <>
      <PageHeader title="Find your people" lede="Join the communities that match what you study. Your feed follows the ones you join." />
      <CommunityNav current="groups" />

      <section aria-labelledby="communities" className="mb-12">
        <SectionHeading id="communities">Communities</SectionHeading>
        <ul className="grid gap-4 sm:grid-cols-2">
          {groups.map((group) => (
            <li key={group.id}>
              <GroupTile group={group} />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="study-groups">
        <SectionHeading id="study-groups" action={<ButtonLink href="/app/community/study-groups/new" size="sm">Start a study group</ButtonLink>}>
          Study groups
        </SectionHeading>
        <p className="mb-4 max-w-2xl text-muted-ink">Small groups run by members, for practising and revising together. Posts inside a study group are visible to its members only.</p>
        {studyGroups.length === 0 ? (
          <EmptyState title="No study groups yet" mark="+" action={<ButtonLink href="/app/community/study-groups/new">Start the first one</ButtonLink>}>
            Pick a topic, set a size and a regular time. Others can find it here and join.
          </EmptyState>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2">
            {studyGroups.map((group) => (
              <li key={group.id}>
                <GroupTile group={group} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
