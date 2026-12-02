import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { param } from "@/lib/format";
import { getActor, homeFor, safeNext } from "@/lib/session";
import { signOutAction, verifyMfaAction } from "../actions";

export const metadata: Metadata = { title: "Two-step verification", robots: { index: false } };

export default async function MfaPage({ searchParams }: PageProps<"/mfa">) {
  const actor = await getActor();
  if (!actor) redirect("/login");
  if (!actor.mfaEnrolled) redirect(actor.kind === "staff" ? "/mfa/setup" : homeFor(actor));
  if (actor.mfaVerified) redirect(homeFor(actor));
  const next = safeNext(param((await searchParams).next), "");

  return (
    <>
      <h1 className="text-[2rem] font-bold">Enter your code</h1>
      <p className="mt-2 text-muted-ink">
        Open your authenticator app and enter the 6-digit code for AfterClass. If you cannot reach your app, use one of your recovery codes.
      </p>
      <ActionForm action={verifyMfaAction} className="mt-6 space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field name="code" label="Verification code" autoComplete="one-time-code" inputMode="text" required maxLength={11} placeholder="123456" />
        <SubmitButton pendingLabel="Checking…">Continue</SubmitButton>
      </ActionForm>
      <form action={signOutAction} className="mt-8 border-t border-line pt-6">
        <button type="submit" className="link">
          Sign out and use a different account
        </button>
      </form>
    </>
  );
}
