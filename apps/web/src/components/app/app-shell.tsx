import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { messaging, notifications } from "@afterclass/server";
import { Notice } from "@/components/ui/primitives";
import { requireMember } from "@/lib/session";
import { ResendVerification } from "./resend-verification";
import { ShellNav, type ShellWorkspace } from "./shell-nav";
import type { WorkspaceKey } from "./nav";

const TALENT_NOTE: Record<string, string | null> = {
  draft: "Application not submitted",
  pending: "Awaiting verification",
  clarification: "More information needed",
  rejected: "Not approved",
  suspended: "Suspended",
  approved: null,
};

const ORG_NOTE: Record<string, string | null> = {
  pending: "Awaiting verification",
  clarification: "More information needed",
  rejected: "Not approved",
  suspended: "Suspended",
  approved: null,
};

/** The signed-in frame: resolves the member, their workspaces and unread counts on every request. */
export async function AppShell({ children }: { children: ReactNode }) {
  const actor = await requireMember();
  const [unreadNotifications, unreadMessages, cookieStore] = await Promise.all([
    notifications.unreadNotificationCount(actor.accountId),
    messaging.unreadMessageCount(actor),
    cookies(),
  ]);

  const workspaces: ShellWorkspace[] = [];
  // D-044: a client account sees the client workspace (and any organisations it belongs to);
  // an expert account sees only the expert workspace. There is no switching between the two.
  if (actor.accountType === "client" && actor.isStudent) workspaces.push({ key: "student", label: "Client", path: "/app/student", note: null });
  if (actor.accountType === "expert" && actor.talentStatus) workspaces.push({ key: "talent", label: "Expert", path: "/app/talent", note: TALENT_NOTE[actor.talentStatus] ?? null });
  for (const membership of actor.accountType === "client" ? actor.memberships : []) {
    workspaces.push({
      key: `partner:${membership.orgId}`,
      label: membership.orgName,
      path: `/app/partner/${membership.orgId}`,
      note: ORG_NOTE[membership.orgStatus] ?? null,
    });
  }
  const remembered = decodeURIComponent(cookieStore.get("ac_ws")?.value ?? "") as WorkspaceKey | "";

  return (
    <ShellNav
      displayName={actor.displayName}
      workspaces={workspaces}
      rememberedWorkspace={remembered || null}
      unreadNotifications={unreadNotifications}
      unreadMessages={unreadMessages}
      accountType={actor.accountType === "expert" ? "expert" : "client"}
    >
      {actor.status === "suspended" ? (
        <Notice tone="danger" title="Your account is suspended" className="mb-6">
          You can still read your records, but you cannot post, book or message. You can appeal or contact support from Settings.
        </Notice>
      ) : null}
      {!actor.emailVerified ? (
        <Notice tone="warning" title="Confirm your email to get started" className="mb-6" action={<ResendVerification />}>
          We sent a link to {actor.email}. Until you confirm it you can look around, but not post requests, join discussions or book.
        </Notice>
      ) : null}
      {children}
    </ShellNav>
  );
}
