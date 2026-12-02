import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireMember } from "@/lib/session";

/** /app sends each member to the workspace they used last, or the one that fits them best. */
export default async function AppIndexPage() {
  const actor = await requireMember();
  const remembered = decodeURIComponent((await cookies()).get("ac_ws")?.value ?? "");
  if (remembered === "student" && actor.isStudent) redirect("/app/student");
  if (remembered === "talent" && actor.talentStatus) redirect("/app/talent");
  if (remembered.startsWith("partner:")) {
    const orgId = remembered.slice("partner:".length);
    if (actor.memberships.some((m) => m.orgId === orgId)) redirect(`/app/partner/${orgId}`);
  }
  // First visit: people who came to run an organisation or to teach start there.
  const membership = actor.memberships[0];
  if (membership) redirect(`/app/partner/${membership.orgId}`);
  if (actor.talentStatus) redirect("/app/talent");
  redirect("/app/student");
}
