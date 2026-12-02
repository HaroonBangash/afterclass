import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ActionForm, Field, SubmitButton } from "@/components/ui/form";
import { Notice } from "@/components/ui/primitives";
import { param } from "@/lib/format";
import { getActor, homeFor, safeNext } from "@/lib/session";
import { signInAction } from "../actions";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safeNext(param(query.next), "");
  const actor = await getActor();
  if (actor && (!actor.mfaEnrolled || actor.mfaVerified)) redirect(next || homeFor(actor));

  return (
    <>
      <h1 className="text-[2rem] font-bold">Welcome back</h1>
      <p className="mt-2 text-muted-ink">Sign in to your AfterClass account.</p>

      <div className="mt-6 space-y-3">
        {param(query.verified) ? <Notice tone="positive" title="Email confirmed">You can sign in now.</Notice> : null}
        {param(query.reset) ? <Notice tone="positive" title="Password updated">Sign in with your new password. Other devices have been signed out.</Notice> : null}
        {param(query.invited) ? <Notice tone="positive" title="Password set">Sign in to finish setting up two-step verification.</Notice> : null}
        {next ? <Notice tone="info">Sign in to continue to the page you asked for.</Notice> : null}
      </div>

      <ActionForm action={signInAction} className="mt-6 space-y-5">
        <input type="hidden" name="next" value={next} />
        <Field name="email" label="Email address" type="email" autoComplete="email" inputMode="email" required />
        <Field name="password" label="Password" type="password" autoComplete="current-password" required />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SubmitButton pendingLabel="Signing in…">Sign in</SubmitButton>
          <Link href="/forgot-password" className="link text-sm">
            Forgotten your password?
          </Link>
        </div>
      </ActionForm>

      <p className="mt-8 border-t border-line pt-6 text-muted-ink">
        New to AfterClass?{" "}
        <Link href="/register" className="link">
          Create a free account
        </Link>
      </p>
    </>
  );
}
