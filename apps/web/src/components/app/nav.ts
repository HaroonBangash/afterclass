/**
 * Navigation for the three member workspaces. Shown or hidden for
 * convenience only — every page and action checks access on the server.
 */
export type WorkspaceKey = "student" | "talent" | `partner:${string}`;

export interface NavItem {
  href: string;
  label: string;
  /** One of the five bottom tabs on small screens (master brief §16 ordering). */
  tab?: string;
  icon: IconName;
  /** Matches the item when the path starts with this (defaults to href). */
  match?: string;
  exact?: boolean;
}

export type IconName =
  | "home"
  | "search"
  | "people"
  | "inbox"
  | "user"
  | "list"
  | "calendar"
  | "wallet"
  | "spark"
  | "badge"
  | "briefcase"
  | "team"
  | "settings"
  | "receipt"
  | "heart"
  | "chart";

export function navFor(workspace: WorkspaceKey): NavItem[] {
  if (workspace === "student") {
    return [
      { href: "/app/student", label: "Home", tab: "Home", icon: "home", exact: true },
      { href: "/app/student/experts", label: "Find experts", tab: "Explore", icon: "search" },
      { href: "/app/projects", label: "Project board", icon: "briefcase" },
      { href: "/app/student/requests", label: "My requests", icon: "list" },
      { href: "/app/student/bookings", label: "Bookings", icon: "calendar" },
      { href: "/app/community", label: "Community", tab: "Community", icon: "people" },
      { href: "/app/student/messages", label: "Messages", tab: "Inbox", icon: "inbox" },
      { href: "/app/student/saved", label: "Saved experts", icon: "heart" },
      { href: "/app/student/payments", label: "Payments", icon: "receipt" },
      { href: "/app/settings", label: "Profile & settings", tab: "Profile", icon: "user" },
    ];
  }
  if (workspace === "talent") {
    return [
      { href: "/app/talent", label: "Dashboard", tab: "Dashboard", icon: "home", exact: true },
      { href: "/app/talent/opportunities", label: "Opportunities", tab: "Opportunities", icon: "spark" },
      { href: "/app/projects", label: "Project board", icon: "search" },
      { href: "/app/talent/proposals", label: "My proposals", icon: "list" },
      { href: "/app/talent/bookings", label: "Bookings", tab: "Bookings", icon: "calendar" },
      { href: "/app/talent/messages", label: "Messages", tab: "Inbox", icon: "inbox" },
      { href: "/app/talent/earnings", label: "Earnings", tab: "Earnings", icon: "wallet" },
      { href: "/app/talent/services", label: "Services", icon: "briefcase" },
      { href: "/app/talent/reviews", label: "Reviews & performance", icon: "chart" },
      { href: "/app/talent/profile", label: "Profile & verification", icon: "badge" },
      { href: "/app/community", label: "Community", icon: "people" },
    ];
  }
  const base = `/app/partner/${workspace.slice("partner:".length)}`;
  return [
    { href: base, label: "Dashboard", tab: "Dashboard", icon: "home", exact: true },
    { href: `${base}/requests`, label: "Requests", tab: "Requests", icon: "list" },
    { href: `${base}/learners`, label: "Learner references", icon: "badge" },
    { href: `${base}/talent`, label: "Talent network", tab: "Talent", icon: "search" },
    { href: `${base}/bookings`, label: "Bookings", tab: "Bookings", icon: "calendar" },
    { href: `${base}/messages`, label: "Messages", icon: "inbox" },
    { href: `${base}/invoices`, label: "Invoices & spending", icon: "receipt" },
    { href: `${base}/team`, label: "Team", icon: "team" },
    { href: `${base}/settings`, label: "Organisation", tab: "Account", icon: "settings" },
  ];
}

/** Which workspace a path belongs to; shared areas (community, settings…) return null. */
export function workspaceFromPath(pathname: string): WorkspaceKey | null {
  if (pathname.startsWith("/app/student")) return "student";
  if (pathname.startsWith("/app/talent")) return "talent";
  const partner = /^\/app\/partner\/([0-9a-f-]{36})/i.exec(pathname);
  if (partner) return `partner:${partner[1]}`;
  return null;
}

export function isActive(item: NavItem, pathname: string): boolean {
  const target = item.match ?? item.href;
  return item.exact ? pathname === target : pathname === target || pathname.startsWith(`${target}/`);
}
