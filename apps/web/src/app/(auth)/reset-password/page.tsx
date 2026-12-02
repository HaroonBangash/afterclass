import type { Metadata } from "next";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { ButtonLink, Notice } from "@/components/ui/primitives";
import { param } from "@/lib/format";
import { resetPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const token = param((await searchParams).token);
  if (!token) {
    return (
      <>
        <h1 className="text-[2rem] font-bold">This link is incomplete</h1>
        <Notice tone="warning" className="mt-5">
          Request a new reset link and open it from your email.
        </Notice>
        <div className="mt-6">
          <ButtonLink href="/forgot-password">Request a new link</ButtonLink>
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="text-[2rem] font-bold">Choose a new password</h1>
      <p className="mt-2 text-muted-ink">Setting a new password signs you out everywhere else.</p>
      <ActionForm action={resetPasswordAction} className="mt-6 space-y-5">
        <input type="hidden" name="token" value={token} />
        <Field name="password" label="New password" type="password" autoComplete="new-password" required hint="At least 12 characters." />
        <SubmitButton pendingLabel="Saving…">Save new password</SubmitButton>
      </ActionForm>
    </>
  );
}
