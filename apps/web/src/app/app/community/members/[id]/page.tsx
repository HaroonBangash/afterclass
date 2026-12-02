import type { Metadata } from "next";
import Link from "next/link";
import { STUDY_LEVELS } from "@afterclass/core";
import { community } from "@afterclass/server";
import { Avatar, ButtonLink, Card, PageHeader, StatusPill } from "@/components/ui/primitives";
import { blockAction } from "@/features/actions";
import { ReportDialog } from "@/features/community-views";
import { date } from "@/lib/format";
import { loadOr404, uuidOr404 } from "@/lib/load";
import { requireMember } from "@/lib/session";

export const metadata: Metadata = { title: "Member" };

export default async function MemberPage({ params }: PageProps<"/app/community/members/[id]">) {
  const actor = await requireMember();
  const memberId = uuidOr404((await params).id);
  const member = await loadOr404(() => community.getMemberCard(actor, memberId));
  const self = member.id === actor.accountId;
  return (
    <div className="max-w-2xl">
      <PageHeader back={{ href: "/app/community", label: "Community" }} title={member.display_name} />
      <Card>
        <div className="flex items-start gap-4">
          <Avatar name={member.display_name} hue={member.avatar_hue} size="lg" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              {member.is_talent ? <StatusPill tone="positive">Verified expert</StatusPill> : null}
              {member.study_level ? <StatusPill>{STUDY_LEVELS.find((l) => l.value === member.study_level)?.label ?? member.study_level}</StatusPill> : null}
            </div>
            <p className="mt-2 whitespace-pre-line">{member.bio || "This member has not written a bio yet."}</p>
            <p className="mt-2 text-sm text-muted-ink">Joined {date(member.created_at)}</p>
          </div>
        </div>
        {member.groups.length > 0 ? (
          <div className="mt-5 border-t border-line pt-4">
            <p className="text-sm font-bold text-muted-ink">Communities</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {member.groups.map((group) => (
                <li key={group.slug}>
                  <Link href={`/app/community/g/${group.slug}`} className="rounded-md bg-lavender px-2.5 py-1 text-sm font-semibold no-underline hover:underline">
                    {group.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
          {member.is_talent ? (
            <ButtonLink href={`/experts/${member.id}`} variant="secondary" size="sm">
              View expert profile
            </ButtonLink>
          ) : null}
          {self ? (
            <ButtonLink href="/app/settings" variant="secondary" size="sm">
              Edit my profile
            </ButtonLink>
          ) : (
            <>
              <form action={blockAction}>
                <input type="hidden" name="accountId" value={member.id} />
                <input type="hidden" name="blocked" value={String(member.blocked_by_me)} />
                <button type="submit" className="btn btn-secondary btn-sm">
                  {member.blocked_by_me ? "Unblock" : "Block"}
                </button>
              </form>
              <ReportDialog objectType="profile" objectId={member.id} label="Report this member" />
            </>
          )}
        </div>
        {!self ? <p className="mt-3 text-sm text-muted-ink">Blocking hides each of you from the other in the community and stops them messaging you. They are not told.</p> : null}
      </Card>
    </div>
  );
}
