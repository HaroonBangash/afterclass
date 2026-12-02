import type { Metadata } from "next";
import Link from "next/link";
import { moderation } from "@afterclass/server";
import { FilterLinks, ReasonAction, StatePill, hrefWith, humanise, type SearchParams } from "@/components/ops/ui";
import { EmptyState, PageHeader } from "@/components/ui/primitives";
import { dateTime, param } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { decideAppealAction } from "../actions";

export const metadata: Metadata = { title: "Appeals" };

const VIEWS = [
  { value: "open", label: "Open" },
  { value: "upheld", label: "Upheld" },
  { value: "declined", label: "Declined" },
];

const ABOUT: Record<string, string> = {
  moderation_case: "A moderation decision",
  verification_case: "A verification decision",
  request: "A rejected learning request",
  account: "An account suspension",
};

export default async function AppealsPage({ searchParams }: { searchParams: SearchParams }) {
  const actor = await requireStaff("reports.handle");
  const requested = param((await searchParams).view);
  const view = VIEWS.some((v) => v.value === requested) ? requested! : "open";
  const appeals = await moderation.listAppeals(actor, { status: view });

  return (
    <>
      <PageHeader
        title="Appeals"
        lede="A second pair of eyes on a decision. The moderator who made the original decision cannot hear its appeal; the service refuses if you try."
      />
      <div className="mb-5">
        <FilterLinks label="Show" current={view} options={VIEWS.map((v) => ({ ...v, href: hrefWith("/ops/appeals", {}, { view: v.value === "open" ? undefined : v.value }) }))} />
      </div>
      {appeals.length === 0 ? (
        <EmptyState title={view === "open" ? "No appeals are waiting" : "Nothing in this view"} mark="✓" />
      ) : (
        <ul className="space-y-4">
          {appeals.map((appeal) => (
            <li key={appeal.id} className="card p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold">{appeal.account_name}</h2>
                  <p className="text-sm text-muted-ink">
                    {ABOUT[appeal.object_type] ?? humanise(appeal.object_type)} · submitted {dateTime(appeal.created_at)}
                    {appeal.object_type === "moderation_case" ? (
                      <>
                        {" · "}
                        <Link href={`/ops/moderation/${appeal.object_id}`} className="link">
                          open the case
                        </Link>
                      </>
                    ) : null}
                  </p>
                </div>
                <StatePill work state={appeal.status} />
              </div>
              <blockquote className="mt-3 whitespace-pre-line break-words rounded-md border-l-4 border-grape bg-grape-wash px-4 py-3">{appeal.statement}</blockquote>
              {appeal.status === "open" ? (
                <>
                  {appeal.object_type !== "moderation_case" ? (
                    <p className="mt-3 text-sm text-muted-ink">
                      Recording an outcome here notifies the member. The decision itself is then acted on by the team that owns it (verification, request review or account administration).
                    </p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-2.5 border-t border-line pt-4">
                    <ReasonAction
                      label="Uphold appeal"
                      title="Uphold this appeal"
                      description={appeal.object_type === "moderation_case" ? "The content is restored and the member is notified." : "The member is notified that their appeal succeeded."}
                      action={decideAppealAction}
                      hidden={{ id: appeal.id, outcome: "uphold" }}
                      variant="primary"
                    />
                    <ReasonAction
                      label="Decline appeal"
                      title="Decline this appeal"
                      description="The original decision stands and the member is notified."
                      action={decideAppealAction}
                      hidden={{ id: appeal.id, outcome: "decline" }}
                      variant="secondary"
                    />
                  </div>
                </>
              ) : appeal.decision_reason ? (
                <p className="mt-3 text-[0.9375rem]">
                  <span className="font-semibold">Outcome reason:</span> {appeal.decision_reason}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
