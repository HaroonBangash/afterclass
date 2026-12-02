import type { Metadata } from "next";
import { ActionForm, SubmitButton } from "@/components/ui/form";
import { ButtonLink, Notice } from "@/components/ui/primitives";
import { param } from "@/lib/format";
import { verifyEmailAction } from "../actions";

export const metadata: Metadata = { title: "Confirm your email", robots: { index: false } };

/**
 * The emailed link lands here and nothing happens until the button is
 * pressed, so mail scanners that pre-open links cannot use up the token.
 */
export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const token = param((await searchParams).token);
  if (!token) {
    return (
      <>
        <h1 className="text-[2rem] font-bold">This link is incomplete</h1>
        <Notice tone="warning" className="mt-5">
          Open the link from your email again, or sign in and ask for a new one from the banner at the top of your workspace.
        </Notice>
        <div className="mt-6">
          <ButtonLink href="/login">Go to sign in</ButtonLink>
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="text-[2rem] font-bold">Confirm your email</h1>
      <p className="mt-3 text-muted-ink">One click and you are all set.</p>
      <ActionForm action={verifyEmailAction} className="mt-6">
        <input type="hidden" name="token" value={token} />
        <SubmitButton pendingLabel="Confirming…">Confirm my email</SubmitButton>
      </ActionForm>
    </>
  );
}
