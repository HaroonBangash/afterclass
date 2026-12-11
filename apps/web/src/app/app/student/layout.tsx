import { redirect } from "next/navigation";
import { requireMember } from "@/lib/session";

/** The client workspace (D-044). Expert accounts are sent to their own workspace. */
export default async function ClientWorkspaceLayout({ children }: LayoutProps<"/app/student">) {
  const actor = await requireMember();
  if (actor.accountType === "expert") redirect("/app/talent");
  return children;
}
