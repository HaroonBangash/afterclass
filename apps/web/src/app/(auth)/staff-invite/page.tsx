import type { Metadata } from "next";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { param } from "@/lib/format";
import { acceptStaffInviteAction } from "../actions";

export const metadata: Metadata = { title: "Set up your staff account", robots: { index: false } };

export default async function StaffInvitePage({ searchParams }: PageProps<"/staff-invite">) {
  const token = param((await searchParams).token);
  if (!token) {
    return (
      <>
        <h1 className="text-[2rem] font-bold">This link is incomplete</h1>
        <Notice tone="warning" className="mt-5">
          Open the invitation link from your email again, or ask an administrator to send a new one.
        </Notice>
      </>
    );
  }
  return (
    <>
      <h1 className="text-[2rem] font-bold">Set up your staff account</h1>
      <p className="mt-2 text-muted-ink">Choose a password. You will set up two-step verification the first time you sign in.</p>
      <ActionForm action={acceptStaffInviteAction} className="mt-6 space-y-5">
        <input type="hidden" name="token" value={token} />
        <Field name="password" label="Password" type="password" autoComplete="new-password" required hint="At least 12 characters. Do not reuse a password from another service." />
        <SubmitButton pendingLabel="Saving…">Set password</SubmitButton>
      </ActionForm>
    </>
  );
}
