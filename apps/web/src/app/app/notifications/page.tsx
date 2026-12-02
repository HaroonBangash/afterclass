import type { Metadata } from "next";
import { NOTIFICATION_CATEGORIES } from "@afterclass/core";
import { notifications } from "@afterclass/server";
import { ButtonLink, EmptyState, PageHeader, Pagination } from "@/components/ui/primitives";
import { cx, dateTime, param } from "@/lib/format";
import { requireMember } from "@/lib/session";
import { markAllNotificationsReadAction, markNotificationReadAction } from "../settings/actions";

export const metadata: Metadata = { title: "Notifications" };

const PAGE_SIZE = 30;
const CATEGORY_LABEL = Object.fromEntries(NOTIFICATION_CATEGORIES.map((c) => [c.value, c.label])) as Record<string, string>;

export default async function NotificationsPage({ searchParams }: PageProps<"/app/notifications">) {
  const actor = await requireMember();
  const page = Math.max(1, Number(param((await searchParams).page)) || 1);
  const items = await notifications.listNotifications(actor, { limit: PAGE_SIZE + 1, offset: (page - 1) * PAGE_SIZE });
  const unread = items.some((item) => !item.read_at);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Notifications"
        actions={
          <>
            {unread ? (
              <form action={markAllNotificationsReadAction}>
                <button type="submit" className="btn btn-secondary btn-sm">
                  Mark all as read
                </button>
              </form>
            ) : null}
            <ButtonLink href="/app/settings/notifications" variant="quiet" size="sm">
              Preferences
            </ButtonLink>
          </>
        }
      />
      {items.length === 0 ? (
        <EmptyState title="You are all caught up" mark="✓">
          Updates about your requests, bookings, messages and communities will appear here.
        </EmptyState>
      ) : (
        <ul className="space-y-2.5">
          {items.slice(0, PAGE_SIZE).map((item) => (
            <li key={item.id}>
              <form action={markNotificationReadAction}>
                <input type="hidden" name="notificationId" value={item.id} />
                <input type="hidden" name="link" value={item.link ?? ""} />
                <button
                  type="submit"
                  className={cx("card flex w-full items-start gap-3 p-4 text-left hover:border-ink", !item.read_at && "border-ink bg-grape-wash")}
                >
                  <span aria-hidden className={cx("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full border border-ink", item.read_at ? "bg-white" : "bg-peach")} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-bold">
                      {item.title}
                      {!item.read_at ? <span className="sr-only"> (unread)</span> : null}
                    </span>
                    <span className="block text-[0.9375rem]">{item.body}</span>
                    <span className="mt-1 block text-sm text-muted-ink">
                      {CATEGORY_LABEL[item.category] ?? item.category} · {dateTime(item.created_at, actor.timezone)}
                    </span>
                  </span>
                  {item.link ? (
                    <span aria-hidden className="mt-1 font-bold text-grape-deep">
                      →
                    </span>
                  ) : null}
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} hasMore={items.length > PAGE_SIZE} hrefFor={(target) => `/app/notifications${target > 1 ? `?page=${target}` : ""}`} />
    </div>
  );
}
