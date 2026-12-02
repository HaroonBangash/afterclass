import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { forgotPasswordAction } from "../actions";

export const metadata: Metadata = { title: "Reset your password", robots: { index: false } };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-[2rem] font-bold">Reset your password</h1>
      <p className="mt-2 text-muted-ink">Enter your email address and we will send you a link to choose a new password.</p>
      <ActionForm action={forgotPasswordAction} className="mt-6 space-y-5">
        <Field name="email" label="Email address" type="email" autoComplete="email" inputMode="email" required />
        <SubmitButton pendingLabel="Sending…">Send reset link</SubmitButton>
      </ActionForm>
      <p className="mt-8 border-t border-line pt-6">
        <Link href="/login" className="link">
          Back to sign in
        </Link>
      </p>
    </>
  );
}
