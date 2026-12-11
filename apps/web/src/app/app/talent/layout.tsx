import { redirect } from "next/navigation";
import { requireMember } from "@/lib/session";

/** The expert workspace (D-044). Client accounts are sent to their own workspace. */
export default async function ExpertWorkspaceLayout({ children }: LayoutProps<"/app/talent">) {
  const actor = await requireMember();
  if (actor.accountType === "client") redirect("/app/student");
  return children;
}
