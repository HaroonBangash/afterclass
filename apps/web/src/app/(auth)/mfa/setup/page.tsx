import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getActor, homeFor } from "@/lib/session";
import { MfaSetup } from "./mfa-setup";

export const metadata: Metadata = { title: "Set up two-step verification", robots: { index: false } };

export default async function MfaSetupPage() {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (actor.mfaEnrolled) redirect(actor.mfaVerified ? homeFor(actor) : "/mfa");
  return (
    <>
      <h1 className="text-[2rem] font-bold">Set up two-step verification</h1>
      <p className="mt-2 text-muted-ink">
        {actor.kind === "staff"
          ? "Staff accounts must use an authenticator app. It takes about a minute."
          : "Add an authenticator app so that a password alone is never enough to get into your account."}
      </p>
      <MfaSetup />
    </>
  );
}
