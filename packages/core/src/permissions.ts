/**
 * Role and permission model (PRD-001 §02, TAD-001 §03).
 *
 * - Member accounts hold `student` and/or `talent` capabilities.
 * - Partner access is never a personal role: it comes from an active
 *   membership of an approved organisation, with an organisation sub-role.
 * - Staff identities are separate accounts (`kind = "staff"`), MFA-protected,
 *   and each staff role maps to a fixed, least-privilege permission set.
 *
 * The server is the only place these are enforced. Interfaces may read them to
 * decide what to *show*, never to decide what is *allowed*.
 */

export const MEMBER_ROLES = ["student", "talent"] as const;
export type MemberRole = (typeof MEMBER_ROLES)[number];

export const STAFF_ROLES = ["admin", "moderator", "support", "finance", "verifier"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const ORG_ROLES = ["owner", "coordinator", "billing", "viewer"] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  admin: "Administrator",
  moderator: "Moderator",
  support: "Support",
  finance: "Finance",
  verifier: "Verification",
};

export const ORG_ROLE_LABEL: Record<OrgRole, string> = {
  owner: "Owner",
  coordinator: "Coordinator",
  billing: "Billing",
  viewer: "Viewer",
};

export const STAFF_PERMISSIONS = [
  "ops.overview.view",
  "users.view",
  "users.suspend",
  "users.privacy",
  "verification.review",
  "requests.moderate",
  "proposals.moderate",
  "listings.moderate",
  "bookings.view",
  "bookings.confirm_completion",
  "community.moderate",
  "reports.handle",
  "support.handle",
  "disputes.view",
  "disputes.triage",
  "finance.view",
  "finance.refund",
  "finance.payout",
  "finance.reconcile",
  "finance.commission",
  "analytics.view",
  "audit.view",
  "settings.manage",
  "staff.manage",
  "automation.manage",
  "data.export",
] as const;
export type StaffPermission = (typeof STAFF_PERMISSIONS)[number];

/**
 * Separation of duties (ACL-02): a moderator cannot initiate a payout or
 * refund; finance cannot edit learner content or moderation evidence;
 * verification staff cannot touch money or moderation.
 */
export const STAFF_ROLE_PERMISSIONS: Record<StaffRole, readonly StaffPermission[]> = {
  admin: STAFF_PERMISSIONS,
  moderator: [
    "ops.overview.view",
    "users.view",
    "requests.moderate",
    "proposals.moderate",
    "listings.moderate",
    "community.moderate",
    "reports.handle",
    "bookings.view",
    "audit.view",
  ],
  support: [
    "ops.overview.view",
    "users.view",
    "support.handle",
    "bookings.view",
    "bookings.confirm_completion",
    "disputes.view",
    "disputes.triage",
    "reports.handle",
  ],
  finance: [
    "ops.overview.view",
    "bookings.view",
    "disputes.view",
    "finance.view",
    "finance.refund",
    "finance.payout",
    "finance.reconcile",
    "finance.commission",
    "analytics.view",
    "audit.view",
    "data.export",
  ],
  verifier: ["ops.overview.view", "users.view", "verification.review"],
};

export function staffPermissionsFor(roles: readonly StaffRole[]): Set<StaffPermission> {
  const set = new Set<StaffPermission>();
  for (const role of roles) {
    for (const permission of STAFF_ROLE_PERMISSIONS[role] ?? []) set.add(permission);
  }
  return set;
}

export function staffCan(roles: readonly StaffRole[], permission: StaffPermission): boolean {
  return roles.some((role) => STAFF_ROLE_PERMISSIONS[role]?.includes(permission));
}

export const ORG_PERMISSIONS = [
  "org.view",
  "org.settings",
  "org.team",
  "org.learners.view",
  "org.learners.manage",
  "org.requests.view",
  "org.requests.manage",
  "org.proposals.select",
  "org.bookings.view",
  "org.bookings.manage",
  "org.messages",
  "org.pay",
  "org.billing.view",
  "org.reports.view",
  "org.talent.manage",
  "org.support",
] as const;
export type OrgPermission = (typeof ORG_PERMISSIONS)[number];

/**
 * Organisation sub-roles (PRD-001 §02 "Partner sub-roles").
 * Billing sees invoices and can pay but gets no learner content; viewer is
 * read-only operational reporting with restricted data.
 */
export const ORG_ROLE_PERMISSIONS: Record<OrgRole, readonly OrgPermission[]> = {
  owner: ORG_PERMISSIONS,
  coordinator: [
    "org.view",
    "org.learners.view",
    "org.learners.manage",
    "org.requests.view",
    "org.requests.manage",
    "org.proposals.select",
    "org.bookings.view",
    "org.bookings.manage",
    "org.messages",
    "org.pay",
    "org.talent.manage",
    "org.support",
  ],
  billing: ["org.view", "org.pay", "org.billing.view", "org.reports.view", "org.support"],
  viewer: ["org.view", "org.requests.view", "org.bookings.view", "org.reports.view"],
};

export function orgCan(role: OrgRole, permission: OrgPermission): boolean {
  return ORG_ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

/** The workspaces an account can switch between (unified account, multiple approved roles). */
export type Workspace =
  | { kind: "student" }
  | { kind: "talent" }
  | { kind: "partner"; orgId: string }
  | { kind: "ops" };

export function workspacePath(workspace: Workspace): string {
  switch (workspace.kind) {
    case "student":
      return "/app/student";
    case "talent":
      return "/app/talent";
    case "partner":
      return `/app/partner/${workspace.orgId}`;
    case "ops":
      return "/ops";
  }
}
