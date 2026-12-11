import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { STAFF_ROLE_LABEL, staffCan, type StaffPermission } from "@afterclass/core";
import { Logo } from "@/components/brand/brand";
import { OpsNav, type OpsNavGroup } from "@/components/ops/nav";
import { PageSkeleton } from "@/components/ui/primitives";
import { requireStaff } from "@/lib/session";
import { signOutAction } from "../(auth)/actions";

export const metadata: Metadata = {
  title: { default: "Operations", template: "%s · AfterClass Operations" },
  robots: { index: false, follow: false },
};

/**
 * The console is session-gated end to end: nothing useful can be prerendered or prefetched
 * ahead of the staff session check, so entering it is allowed to block on the server.
 * Navigations between console pages still stream behind the loading.tsx boundaries.
 */
export const instant = false;

const NAV: Array<{ title: string | null; items: Array<{ href: string; label: string; permission: StaffPermission }> }> = [
  { title: null, items: [{ href: "/ops", label: "Overview", permission: "ops.overview.view" }] },
  {
    title: "Queues",
    items: [
      { href: "/ops/verification", label: "Verification", permission: "verification.review" },
      { href: "/ops/requests", label: "Request review", permission: "requests.moderate" },
      { href: "/ops/proposals", label: "Proposal review", permission: "proposals.moderate" },
      { href: "/ops/listings", label: "Service listings", permission: "listings.moderate" },
      { href: "/ops/moderation", label: "Reports & moderation", permission: "reports.handle" },
      { href: "/ops/appeals", label: "Appeals", permission: "reports.handle" },
      { href: "/ops/support", label: "Support tickets", permission: "support.handle" },
    ],
  },
  {
    title: "Marketplace",
    items: [
      { href: "/ops/bookings", label: "Bookings", permission: "bookings.view" },
      { href: "/ops/cases", label: "Disputes & refunds", permission: "disputes.view" },
      { href: "/ops/finance", label: "Finance", permission: "finance.view" },
    ],
  },
  {
    title: "People",
    items: [
      { href: "/ops/people", label: "Accounts", permission: "users.view" },
      { href: "/ops/organisations", label: "Partner organisations", permission: "users.view" },
      { href: "/ops/privacy", label: "Privacy requests", permission: "users.privacy" },
    ],
  },
  {
    title: "Insight",
    items: [
      { href: "/ops/analytics", label: "Analytics", permission: "analytics.view" },
      { href: "/ops/audit", label: "Audit log", permission: "audit.view" },
    ],
  },
  {
    title: "System",
    items: [
      { href: "/ops/settings", label: "Settings", permission: "settings.manage" },
      { href: "/ops/staff", label: "Staff & permissions", permission: "staff.manage" },
      { href: "/ops/automation", label: "Automation", permission: "automation.manage" },
    ],
  },
];

/**
 * The console frame. Navigation lists only what this person's roles can reach.
 * That is a convenience: each page and each action checks the permission again
 * on the server, and the domain services enforce it a third time.
 */
async function Shell({ children }: { children: ReactNode }) {
  const actor = await requireStaff("ops.overview.view");
  const groups: OpsNavGroup[] = NAV.map((group) => ({
    title: group.title,
    items: group.items.filter((item) => staffCan(actor.staffRoles, item.permission)).map(({ href, label }) => ({ href, label })),
  })).filter((group) => group.items.length > 0);
  const roles = actor.staffRoles.map((role) => STAFF_ROLE_LABEL[role]).join(" · ");

  const identity = (
    <div className="min-w-0">
      <p className="truncate font-bold">{actor.displayName}</p>
      <p className="truncate text-sm opacity-75">{roles}</p>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[16.5rem_minmax(0,1fr)]">
      {/* Large screens: fixed ink sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto bg-band text-white lg:flex">
        <div className="px-5 pb-4 pt-5">
          <Logo href="/ops" tone="white" />
          <p className="mt-1 font-display text-xs font-bold uppercase tracking-[0.14em] text-lime">Operations</p>
        </div>
        <div className="flex-1 px-2.5 pb-4">
          <OpsNav groups={groups} />
        </div>
        <div className="border-t border-white/15 p-4">
          {identity}
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <Link href="/ops/account" className="font-semibold text-lime underline underline-offset-4 hover:no-underline">
              Account security
            </Link>
            <form action={signOutAction}>
              <button type="submit" className="font-semibold text-white underline underline-offset-4 hover:no-underline">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        {/* Small screens: top bar with a native disclosure menu */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-3 bg-band px-4 py-2.5 text-white lg:hidden">
          <span className="flex items-baseline gap-2">
            <Logo href="/ops" tone="white" />
            <span className="font-display text-[0.6875rem] font-bold uppercase tracking-[0.14em] text-lime">Ops</span>
          </span>
          <details className="group">
            <summary className="btn btn-sm cursor-pointer list-none border-white bg-transparent text-white [&::-webkit-details-marker]:hidden">
              <span className="group-open:hidden">Menu</span>
              <span className="hidden group-open:inline">Close</span>
            </summary>
            <div className="absolute inset-x-0 top-full max-h-[calc(100dvh-3.5rem)] overflow-y-auto border-b-[1.5px] border-ink bg-white p-3 text-ink">
              <OpsNav groups={groups} onDark={false} />
              <div className="mt-4 border-t border-line px-3 pt-3">
                {identity}
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <Link href="/ops/account" className="link">
                    Account security
                  </Link>
                  <form action={signOutAction}>
                    <button type="submit" className="link">
                      Sign out
                    </button>
                  </form>
                </div>
              </div>
            </div>
          </details>
        </header>
        <main id="main" className="mx-auto w-full max-w-[82rem] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}

export default function OpsLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-[82rem] px-4 py-8 sm:px-8">
          <PageSkeleton />
        </div>
      }
    >
      <Shell>{children}</Shell>
    </Suspense>
  );
}
