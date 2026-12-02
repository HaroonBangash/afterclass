import { OrgStatusBanner, getOrg } from "@/features/partner/org";

/**
 * Every page of an organisation's workspace. Resolving the organisation here
 * means a member of a different organisation — or of none — gets a 404 for
 * the whole subtree, and the verification status is visible on every page.
 */
export default async function PartnerOrgLayout({ children, params }: LayoutProps<"/app/partner/[orgId]">) {
  const org = await getOrg((await params).orgId);
  return (
    <>
      <OrgStatusBanner org={org} />
      {children}
    </>
  );
}
