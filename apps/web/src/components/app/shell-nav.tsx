"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { signOutAction } from "@/app/(auth)/actions";
import { Logo } from "@/components/brand/brand";
import { cx } from "@/lib/format";
import { isActive, navFor, workspaceFromPath, type IconName, type NavItem, type WorkspaceKey } from "./nav";

export interface ShellWorkspace {
  key: WorkspaceKey;
  label: string;
  path: string;
  /** e.g. "Awaiting verification" */
  note: string | null;
}

export interface ShellProps {
  displayName: string;
  workspaces: ShellWorkspace[];
  /** The workspace remembered from the last visit, used on shared pages such as Community. */
  rememberedWorkspace: WorkspaceKey | null;
  unreadNotifications: number;
  unreadMessages: number;
  canStartTalent: boolean;
  children: ReactNode;
}

const ICONS: Record<IconName, string> = {
  home: "M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  search: "M10.5 3a7.5 7.5 0 1 0 4.7 13.3l4.2 4.2 1.4-1.4-4.2-4.2A7.5 7.5 0 0 0 10.5 3zm0 2a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11z",
  people: "M8 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zm8.5 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM1.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6zm14.6 0c0-1.9-.6-3.5-1.7-4.7a6 6 0 0 1 8.1 4.7z",
  inbox: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 3.2V18h14V7.2l-7 5.4z",
  user: "M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zm-8 9c0-4.4 3.6-7 8-7s8 2.6 8 7z",
  list: "M4 5h2v2H4zm4 0h12v2H8zM4 11h2v2H4zm4 0h12v2H8zm-4 6h2v2H4zm4 0h12v2H8z",
  calendar: "M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zm-2 8v9h14v-9zm0-2h14V6H5z",
  wallet: "M4 5h14a2 2 0 0 1 2 2v1h1v8h-1v1a2 2 0 0 1-2 2H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2v10h13v-1h-4a4 4 0 0 1 0-8h4V7zm9 3a2 2 0 0 0 0 4h5v-4z",
  spark: "M12 2l2.2 6.3L21 9l-5.2 4 1.9 6.8L12 16l-5.7 3.8L8.2 13 3 9l6.8-.7z",
  badge: "M12 2l2.4 2 3.1-.4 1.2 2.9 2.9 1.2-.4 3.1 2 2.4-2 2.4.4 3.1-2.9 1.2-1.2 2.9-3.1-.4-2.4 2-2.4-2-3.1.4-1.2-2.9-2.9-1.2.4-3.1-2-2.4 2-2.4-.4-3.1 2.9-1.2 1.2-2.9 3.1.4zm-1.2 13.6 5.3-5.9-1.5-1.3-3.9 4.3-2-2-1.4 1.4z",
  briefcase: "M9 3h6a1 1 0 0 1 1 1v2h4a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h4V4a1 1 0 0 1 1-1zm1 3h4V5h-4zM5 8v4h14V8zm0 6v4h14v-4h-5v1h-4v-1z",
  team: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM5 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zm14 0a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5zm-5 0c0-2.5 1.7-4.4 4-4.9A7.6 7.6 0 0 0 4 20zm19 0a7.600 7.600 0 0 0-1-4.900c2.300.500 4 2.400 4 4.900z",
  settings: "M10.3 2h3.4l.6 2.6 1.6.7 2.300-1.400 2.400 2.400-1.400 2.300.700 1.600L22 10.300v3.400l-2.600.600-.700 1.600 1.400 2.300-2.400 2.400-2.300-1.400-1.600.700L13.700 22h-3.400l-.600-2.600-1.600-.700-2.300 1.400-2.400-2.400 1.400-2.300-.700-1.600L2 13.700v-3.400l2.600-.600.700-1.600-1.400-2.300 2.400-2.400 2.300 1.400 1.600-.700zM12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z",
  receipt: "M5 2h14v20l-3-2-2 2-2-2-2 2-2-2-3 2zm2 3v13.300l1-.700 2 2 2-2 2 2 2-2 1 .700V5zm2 3h6v2H9zm0 4h6v2H9z",
  heart: "M12 21s-8-5.300-8-11.300A4.700 4.700 0 0 1 12 6.500a4.700 4.700 0 0 1 8 3.200C20 15.700 12 21 12 21z",
  chart: "M4 20V4h2v14h14v2zm4-4v-6h3v6zm5 0V7h3v9zm5 0v-4h2v4z",
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="currentColor">
      <path d={ICONS[name]} />
    </svg>
  );
}

function Count({ value, label }: { value: number; label: string }) {
  if (value <= 0) return null;
  return (
    <span className="ml-auto rounded-full bg-peach px-2 py-0.5 text-xs font-bold text-ink">
      {value > 99 ? "99+" : value}
      <span className="sr-only"> {label}</span>
    </span>
  );
}

export function ShellNav({ displayName, workspaces, rememberedWorkspace, unreadNotifications, unreadMessages, canStartTalent, children }: ShellProps) {
  const pathname = usePathname();
  const fromPath = workspaceFromPath(pathname);
  const known = (key: WorkspaceKey | null) => (key && workspaces.some((w) => w.key === key) ? key : null);
  const current = known(fromPath) ?? known(rememberedWorkspace) ?? workspaces[0]?.key ?? "student";
  const currentWorkspace = workspaces.find((w) => w.key === current);
  const items = navFor(current);
  const tabs = items.filter((item) => item.tab);

  // Remember the workspace so shared pages (Community, Settings…) keep showing its navigation.
  useEffect(() => {
    if (fromPath) document.cookie = `ac_ws=${encodeURIComponent(fromPath)}; path=/; max-age=31536000; samesite=lax`;
  }, [fromPath]);

  const linkClass = (item: NavItem) =>
    cx(
      "flex min-h-[44px] items-center gap-3 rounded-md px-3 text-[0.9375rem] font-semibold no-underline",
      isActive(item, pathname) ? "bg-grape text-white" : "text-ink hover:bg-lavender",
    );
  const badgeFor = (item: NavItem) => (item.icon === "inbox" ? <Count value={unreadMessages} label="unread messages" /> : null);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      {/* ── Sidebar (large screens) ─────────────────────────────────────── */}
      <aside className="hidden border-r border-line bg-white lg:flex lg:flex-col">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto p-4">
          <div className="px-2 py-2">
            <Logo href="/app" />
          </div>
          <WorkspaceSwitcher workspaces={workspaces} current={current} canStartTalent={canStartTalent} />
          <nav aria-label={`${currentWorkspace?.label ?? "Workspace"} navigation`} className="mt-3 space-y-1">
            {items.map((item) => (
              <Link key={item.href} href={item.href} aria-current={isActive(item, pathname) ? "page" : undefined} className={linkClass(item)}>
                <Icon name={item.icon} />
                {item.label}
                {badgeFor(item)}
              </Link>
            ))}
          </nav>
          <nav aria-label="Account" className="mt-auto space-y-1 border-t border-line pt-3">
            <Link href="/app/notifications" className={linkClass({ href: "/app/notifications", label: "Notifications", icon: "spark" })}>
              <Icon name="spark" />
              Notifications
              <Count value={unreadNotifications} label="unread notifications" />
            </Link>
            <Link href="/app/support" className={linkClass({ href: "/app/support", label: "Support", icon: "heart" })}>
              <Icon name="heart" />
              Help & support
            </Link>
            <Link href="/app/settings" className={linkClass({ href: "/app/settings", label: "Settings", icon: "settings" })}>
              <Icon name="settings" />
              Settings
            </Link>
            <form action={signOutAction}>
              <button type="submit" className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-left text-[0.9375rem] font-semibold text-muted-ink hover:bg-lavender hover:text-ink">
                <span aria-hidden className="w-5 text-center">
                  ↩
                </span>
                Sign out
              </button>
            </form>
            <p className="truncate px-3 pt-1 text-sm text-muted-ink">Signed in as {displayName}</p>
          </nav>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* ── Top bar (small and medium screens) ───────────────────────── */}
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-line bg-canvas px-4 py-2.5 lg:hidden">
          <Logo href="/app" />
          <span className="ml-1 truncate rounded-md bg-lavender px-2 py-1 text-xs font-bold">{currentWorkspace?.label}</span>
          <Link href="/app/notifications" className="btn btn-quiet btn-sm ml-auto relative" aria-label={`Notifications${unreadNotifications ? `, ${unreadNotifications} unread` : ""}`}>
            <Icon name="spark" />
            {unreadNotifications > 0 ? <span aria-hidden className="absolute right-1 top-1 h-2.5 w-2.5 rounded-full border border-ink bg-peach" /> : null}
          </Link>
          <details className="group relative">
            <summary className="btn btn-secondary btn-sm cursor-pointer list-none [&::-webkit-details-marker]:hidden">
              <span aria-hidden className="group-open:hidden">
                ☰
              </span>
              <span aria-hidden className="hidden group-open:inline">
                ✕
              </span>
              <span className="sr-only">Menu</span>
            </summary>
            <div className="absolute right-0 top-[calc(100%+0.5rem)] max-h-[75dvh] w-72 overflow-y-auto rounded-lg border-[1.5px] border-ink bg-white p-2 shadow-sticker">
              <WorkspaceSwitcher workspaces={workspaces} current={current} canStartTalent={canStartTalent} compact />
              <nav aria-label="All pages" className="mt-2 space-y-1 border-t border-line pt-2">
                {items.map((item) => (
                  <Link key={item.href} href={item.href} className={linkClass(item)}>
                    <Icon name={item.icon} />
                    {item.label}
                    {badgeFor(item)}
                  </Link>
                ))}
                <Link href="/app/support" className={linkClass({ href: "/app/support", label: "Support", icon: "heart" })}>
                  <Icon name="heart" />
                  Help & support
                </Link>
                <Link href="/app/settings" className={linkClass({ href: "/app/settings", label: "Settings", icon: "settings" })}>
                  <Icon name="settings" />
                  Settings
                </Link>
                <form action={signOutAction}>
                  <button type="submit" className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-left font-semibold text-muted-ink hover:bg-lavender">
                    <span aria-hidden className="w-5 text-center">
                      ↩
                    </span>
                    Sign out
                  </button>
                </form>
              </nav>
            </div>
          </details>
        </header>

        <main id="main" className="mx-auto w-full max-w-[68rem] flex-1 px-4 pb-28 pt-6 sm:px-8 sm:pt-9 lg:pb-16">
          {children}
        </main>

        {/* ── Bottom tabs (small screens): five destinations per role ───── */}
        <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          <ul className="mx-auto grid max-w-lg grid-cols-5">
            {tabs.map((item) => {
              const active = isActive(item, pathname);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cx("relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-bold no-underline", active ? "text-grape-deep" : "text-muted-ink")}
                  >
                    <span className={cx("rounded-md px-3 py-0.5", active && "bg-lavender")}>
                      <Icon name={item.icon} />
                    </span>
                    {item.tab}
                    {item.icon === "inbox" && unreadMessages > 0 ? <span aria-hidden className="absolute right-[26%] top-1.5 h-2.5 w-2.5 rounded-full border border-ink bg-peach" /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
    </div>
  );
}

function WorkspaceSwitcher({ workspaces, current, canStartTalent, compact }: { workspaces: ShellWorkspace[]; current: WorkspaceKey; canStartTalent: boolean; compact?: boolean }) {
  const hasPartner = workspaces.some((w) => w.key.startsWith("partner:"));
  return (
    <nav aria-label="Workspace" className={cx(!compact && "mt-3")}>
      <p aria-hidden className="px-3 pb-1 text-xs font-bold uppercase tracking-wider text-muted-ink">
        Workspace
      </p>
      <ul className="space-y-1">
        {workspaces.map((workspace) => {
          const active = workspace.key === current;
          return (
            <li key={workspace.key}>
              <Link
                href={workspace.path}
                aria-current={active ? "true" : undefined}
                className={cx(
                  "flex min-h-[44px] items-center gap-2.5 rounded-md border-[1.5px] px-3 py-1.5 text-[0.9375rem] font-bold no-underline",
                  active ? "border-ink bg-lime" : "border-transparent hover:bg-lavender",
                )}
              >
                <span aria-hidden className={cx("h-2.5 w-2.5 rounded-sm border border-ink", workspace.key === "student" ? "bg-peach" : workspace.key === "talent" ? "bg-lavender" : "bg-blue")} />
                <span className="min-w-0">
                  <span className="block truncate">{workspace.label}</span>
                  {workspace.note ? <span className="block text-xs font-semibold text-muted-ink">{workspace.note}</span> : null}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <div className="mt-1.5 space-y-0.5 px-3 text-sm">
        {canStartTalent ? (
          <Link href="/app/talent/profile" className="link block py-1 no-underline hover:underline">
            + Become an expert
          </Link>
        ) : null}
        {!hasPartner ? (
          <Link href="/app/partner/apply" className="link block py-1 no-underline hover:underline">
            + Register an organisation
          </Link>
        ) : null}
      </div>
    </nav>
  );
}
